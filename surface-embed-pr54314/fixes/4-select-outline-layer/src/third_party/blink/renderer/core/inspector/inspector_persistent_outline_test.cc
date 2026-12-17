// Copyright 2026 The Chromium Authors
// Use of this source code is governed by a BSD-style license that can be
// found in the LICENSE file.

#include "third_party/blink/renderer/core/inspector/inspector_persistent_outline.h"

#include "testing/gtest/include/gtest/gtest.h"
#include "third_party/blink/renderer/core/dom/document.h"
#include "third_party/blink/renderer/core/dom/element.h"
#include "third_party/blink/renderer/core/frame/local_frame.h"
#include "third_party/blink/renderer/core/frame/local_frame_view.h"
#include "third_party/blink/renderer/core/html_names.h"
#include "third_party/blink/renderer/core/layout/layout_object.h"
#include "third_party/blink/renderer/core/paint/fragment_data.h"
#include "third_party/blink/renderer/core/paint/object_paint_properties.h"
#include "third_party/blink/renderer/core/testing/core_unit_test_helper.h"
#include "third_party/blink/renderer/platform/graphics/graphics_context.h"
#include "third_party/blink/renderer/platform/graphics/paint/effect_paint_property_node.h"
#include "third_party/blink/renderer/platform/graphics/paint/paint_artifact.h"
#include "third_party/blink/renderer/platform/graphics/paint/paint_chunk.h"
#include "third_party/blink/renderer/platform/graphics/paint/paint_controller.h"
#include "third_party/blink/renderer/platform/graphics/paint/property_tree_state.h"
#include "third_party/blink/renderer/platform/heap/garbage_collected.h"
#include "third_party/blink/renderer/platform/heap/persistent.h"
#include "third_party/blink/renderer/platform/wtf/gc_plugin.h"
#include "ui/gfx/geometry/rect.h"

namespace blink {

namespace {

// What one painted chunk of outlines looks like.
// The node pointers are only compared, while the painted artifact that holds
// the nodes is alive, so they are not traced.
struct PaintedChunk {
  GC_PLUGIN_IGNORE("test-only; compared, never dereferenced")
  const TransformPaintPropertyNode* transform = nullptr;
  GC_PLUGIN_IGNORE("test-only; compared, never dereferenced")
  const ClipPaintPropertyNode* clip = nullptr;
  GC_PLUGIN_IGNORE("test-only; compared, never dereferenced")
  const EffectPaintPropertyNode* effect = nullptr;
  gfx::Rect bounds;
  wtf_size_t item_count = 0;
};

InspectorPersistentOutlineStyle LineStyle(float width = 2) {
  InspectorPersistentOutlineStyle style;
  style.line_color = Color(0x76, 0x80, 0xFF);
  style.fill_color = Color::FromRGBA(160, 168, 255, 51);
  style.line_width = width;
  return style;
}

}  // namespace

class InspectorPersistentOutlineTest : public RenderingTest {
 protected:
  void SetUp() override {
    RenderingTest::SetUp();
    outlines_ = MakeGarbageCollected<InspectorPersistentOutlines>(GetFrame());
  }

  InspectorPersistentOutlines& Outlines() { return *outlines_; }

  // Runs the lifecycle and the two hooks the overlay agent forwards (after
  // pre-paint, and after the frame contents are painted), and returns the
  // chunks the outlines painted into a paint controller of their own.
  Vector<PaintedChunk> PaintOutlines() {
    UpdateAllLifecyclePhasesForTest();
    Outlines().UpdatePrePaint();

    PaintController controller;
    controller.UpdateCurrentPaintChunkProperties(PropertyTreeState::Root());
    {
      GraphicsContext context(controller);
      Outlines().Paint(context);
    }
    const PaintArtifact& artifact = controller.CommitNewDisplayItems();

    Vector<PaintedChunk> chunks;
    wtf_size_t chunk_index = 0;
    for (const PaintChunk& chunk : artifact.GetPaintChunks()) {
      PaintedChunk painted;
      painted.transform = &chunk.properties.Transform().Unalias();
      painted.clip = &chunk.properties.Clip().Unalias();
      painted.effect = &chunk.properties.Effect().Unalias();
      painted.bounds = chunk.drawable_bounds;
      painted.item_count = artifact.DisplayItemsInChunk(chunk_index++).size();
      chunks.push_back(painted);
    }
    return chunks;
  }

  const FragmentData& FirstFragmentOf(const char* id) {
    return GetLayoutObjectByElementId(id)->FirstFragment();
  }

 private:
  Persistent<InspectorPersistentOutlines> outlines_;
};

// The point of the whole feature: the outline is painted in the node's own
// property tree state, so the compositor scrolls and clips it with the node.
TEST_F(InspectorPersistentOutlineTest, UsesTheNodesScrollAndClipNodes) {
  SetBodyInnerHTML(R"HTML(
    <style>body { margin: 0 }</style>
    <div id="scroller" style="width: 200px; height: 200px; overflow: scroll">
      <div style="height: 300px"></div>
      <div id="target" style="width: 100px; height: 50px"></div>
      <div style="height: 1000px"></div>
    </div>
  )HTML");
  ASSERT_TRUE(Outlines().Set("selected", GetElementById("target"), LineStyle()));

  Vector<PaintedChunk> chunks = PaintOutlines();
  ASSERT_EQ(1u, chunks.size());
  const PropertyTreeStateOrAlias target_state =
      FirstFragmentOf("target").LocalBorderBoxProperties();
  EXPECT_EQ(&target_state.Transform().Unalias(), chunks[0].transform);
  EXPECT_EQ(&target_state.Clip().Unalias(), chunks[0].clip);
  EXPECT_EQ(&EffectPaintPropertyNode::Root(), chunks[0].effect);

  // That transform is the scroller's scroll translation, and that clip is
  // not the root clip: scrolling and overflow clipping need no repaint.
  const ObjectPaintProperties* scroller_properties =
      FirstFragmentOf("scroller").PaintProperties();
  ASSERT_TRUE(scroller_properties);
  ASSERT_TRUE(scroller_properties->ScrollTranslation());
  EXPECT_EQ(scroller_properties->ScrollTranslation(), chunks[0].transform);
  EXPECT_NE(&ClipPaintPropertyNode::Root(), chunks[0].clip);

  // In the scrolling contents space: the box, plus a 2px line outside it.
  EXPECT_EQ(gfx::Rect(-2, 298, 104, 54), chunks[0].bounds);
}

TEST_F(InspectorPersistentOutlineTest, ScrollingDoesNotChangeWhatIsPainted) {
  SetBodyInnerHTML(R"HTML(
    <style>body { margin: 0 }</style>
    <div id="scroller" style="width: 200px; height: 200px; overflow: scroll">
      <div style="height: 300px"></div>
      <div id="target" style="width: 100px; height: 50px"></div>
      <div style="height: 1000px"></div>
    </div>
  )HTML");
  ASSERT_TRUE(Outlines().Set("selected", GetElementById("target"), LineStyle()));
  PaintOutlines();
  InspectorPersistentOutline* outline = Outlines().outlines()[0];
  const auto geometry_before = outline->geometry();
  ASSERT_EQ(1u, geometry_before.size());

  GetElementById("scroller")->setScrollTop(250);
  UpdateAllLifecyclePhasesForTest();

  // Nothing to repaint: the rects are the same, and the only thing that
  // changed is the value of the scroll translation node.
  EXPECT_FALSE(outline->UpdatePrePaint(GetFrame(), 1.f, /*hidden=*/false));
  EXPECT_TRUE(geometry_before == outline->geometry());
}

TEST_F(InspectorPersistentOutlineTest, LayoutChangeInvalidates) {
  SetBodyInnerHTML(R"HTML(
    <style>body { margin: 0 }</style>
    <div id="target" style="width: 100px; height: 50px"></div>
  )HTML");
  ASSERT_TRUE(Outlines().Set("selected", GetElementById("target"), LineStyle()));
  Vector<PaintedChunk> chunks = PaintOutlines();
  ASSERT_EQ(1u, chunks.size());
  EXPECT_EQ(gfx::Rect(-2, -2, 104, 54), chunks[0].bounds);

  GetElementById("target")->setAttribute(
      html_names::kStyleAttr, AtomicString("width: 300px; height: 80px"));
  chunks = PaintOutlines();
  ASSERT_EQ(1u, chunks.size());
  EXPECT_EQ(gfx::Rect(-2, -2, 304, 84), chunks[0].bounds);
  EXPECT_TRUE(GetFrame().View()->VisualViewportOrOverlayNeedsRepaintForTesting());
}

TEST_F(InspectorPersistentOutlineTest, AddsNothingToThePage) {
  SetBodyInnerHTML(R"HTML(
    <style>body { margin: 0 }</style>
    <div id="target" style="width: 100px; height: 50px"></div>
  )HTML");
  Element* target = GetElementById("target");
  const String html_before = GetDocument().documentElement()->outerHTML();

  InspectorPersistentOutlineStyle style = LineStyle();
  style.has_bubble = true;
  style.bubble_offset = gfx::Vector2dF(80, 0);
  style.bubble_color = style.line_color;
  style.bubble_dot_color = Color::kWhite;
  ASSERT_TRUE(Outlines().Set("selected", target, style));
  ASSERT_EQ(1u, PaintOutlines().size());

  EXPECT_EQ(html_before, GetDocument().documentElement()->outerHTML());
  // The fill, the line and the badge do not take hit tests.
  EXPECT_EQ(target, GetDocument().ElementFromPoint(50, 25));
  EXPECT_EQ(target, GetDocument().ElementFromPoint(90, 10));
  EXPECT_EQ(target, GetDocument().ElementFromPoint(0, 0));
}

TEST_F(InspectorPersistentOutlineTest, NodeWithoutABoxPaintsNothing) {
  SetBodyInnerHTML(R"HTML(
    <div id="target" style="width: 100px; height: 50px"></div>
  )HTML");
  Element* target = GetElementById("target");
  ASSERT_TRUE(Outlines().Set("selected", target, LineStyle()));
  EXPECT_EQ(1u, PaintOutlines().size());

  target->setAttribute(html_names::kStyleAttr, AtomicString("display: none"));
  EXPECT_EQ(0u, PaintOutlines().size());
  EXPECT_TRUE(Outlines().outlines()[0]->geometry().empty());

  // The entry is kept, so the outline returns with the box.
  target->setAttribute(html_names::kStyleAttr,
                       AtomicString("width: 10px; height: 10px"));
  EXPECT_EQ(1u, PaintOutlines().size());

  target->remove();
  EXPECT_EQ(0u, PaintOutlines().size());
}

TEST_F(InspectorPersistentOutlineTest, HiddenPaintsNothingAndComesBack) {
  SetBodyInnerHTML(R"HTML(
    <div id="target" style="width: 100px; height: 50px"></div>
  )HTML");
  ASSERT_TRUE(Outlines().Set("selected", GetElementById("target"), LineStyle()));
  EXPECT_EQ(1u, PaintOutlines().size());
  Outlines().SetHidden(true);
  EXPECT_EQ(0u, PaintOutlines().size());
  Outlines().SetHidden(false);
  EXPECT_EQ(1u, PaintOutlines().size());
}

TEST_F(InspectorPersistentOutlineTest, SeveralOutlinesAndReplaceById) {
  SetBodyInnerHTML(R"HTML(
    <style>body { margin: 0 } div { width: 100px; height: 50px }</style>
    <div id="a"></div>
    <div id="b"></div>
  )HTML");
  ASSERT_TRUE(Outlines().Set("hover", GetElementById("a"), LineStyle()));
  ASSERT_TRUE(Outlines().Set("selected", GetElementById("b"), LineStyle()));
  ASSERT_EQ(2u, Outlines().outlines().size());

  // Both boxes share one property tree state, so they share one chunk.
  Vector<PaintedChunk> chunks = PaintOutlines();
  ASSERT_EQ(1u, chunks.size());
  EXPECT_EQ(2u, chunks[0].item_count);
  EXPECT_EQ(gfx::Rect(-2, -2, 104, 104), chunks[0].bounds);

  // Setting an id again moves that outline; it does not add one.
  ASSERT_TRUE(Outlines().Set("hover", GetElementById("b"), LineStyle()));
  ASSERT_EQ(2u, Outlines().outlines().size());
  chunks = PaintOutlines();
  ASSERT_EQ(1u, chunks.size());
  EXPECT_EQ(gfx::Rect(-2, 48, 104, 54), chunks[0].bounds);

  EXPECT_TRUE(Outlines().Remove("hover"));
  EXPECT_FALSE(Outlines().Remove("hover"));
  EXPECT_EQ(1u, Outlines().outlines().size());
  Outlines().Clear();
  EXPECT_TRUE(Outlines().IsEmpty());
  EXPECT_EQ(0u, PaintOutlines().size());
}

TEST_F(InspectorPersistentOutlineTest, CapsTheNumberOfOutlines) {
  SetBodyInnerHTML("<div id='target'></div>");
  for (wtf_size_t i = 0; i < InspectorPersistentOutlines::kMaxOutlines; ++i) {
    EXPECT_TRUE(Outlines().Set(String::Number(i), GetElementById("target"),
                               LineStyle()));
  }
  EXPECT_FALSE(Outlines().Set("one-too-many", GetElementById("target"),
                              LineStyle()));
  // Replacing an existing id is still allowed at the cap.
  EXPECT_TRUE(Outlines().Set("0", GetElementById("target"), LineStyle(4)));
}

// The node's opacity and filters must not fade or blur the outline.
TEST_F(InspectorPersistentOutlineTest, IgnoresTheNodesEffects) {
  SetBodyInnerHTML(R"HTML(
    <div style="opacity: 0.2; filter: blur(4px)">
      <div id="target" style="width: 100px; height: 50px; opacity: 0.5"></div>
    </div>
  )HTML");
  ASSERT_TRUE(Outlines().Set("selected", GetElementById("target"), LineStyle()));
  Vector<PaintedChunk> chunks = PaintOutlines();
  ASSERT_EQ(1u, chunks.size());
  EXPECT_EQ(&EffectPaintPropertyNode::Root(), chunks[0].effect);
  EXPECT_NE(&FirstFragmentOf("target").LocalBorderBoxProperties().Effect().Unalias(),
            chunks[0].effect);
}

// A 2px line stays 2px on screen inside a scaled subtree: it is painted 1px
// wide in the node's own space.
TEST_F(InspectorPersistentOutlineTest, LineWidthIsConstantOnScreen) {
  SetBodyInnerHTML(R"HTML(
    <style>body { margin: 0 }</style>
    <div style="transform: scale(2); transform-origin: 0 0">
      <div id="target" style="width: 100px; height: 50px"></div>
    </div>
  )HTML");
  ASSERT_TRUE(Outlines().Set("selected", GetElementById("target"), LineStyle()));
  Vector<PaintedChunk> chunks = PaintOutlines();
  ASSERT_EQ(1u, chunks.size());
  EXPECT_EQ(0.5f, Outlines().outlines()[0]->geometry()[0].unit);
  EXPECT_EQ(gfx::Rect(-1, -1, 102, 52), chunks[0].bounds);
}

TEST_F(InspectorPersistentOutlineTest, InsetLineStaysInsideTheBox) {
  SetBodyInnerHTML(R"HTML(
    <style>body { margin: 0 }</style>
    <div id="target" style="width: 100px; height: 50px"></div>
  )HTML");
  InspectorPersistentOutlineStyle style = LineStyle();
  style.inset = true;
  ASSERT_TRUE(Outlines().Set("selected", GetElementById("target"), style));
  Vector<PaintedChunk> chunks = PaintOutlines();
  ASSERT_EQ(1u, chunks.size());
  EXPECT_EQ(gfx::Rect(0, 0, 100, 50), chunks[0].bounds);
}

// An inline element broken over lines gets one ring per line box.
TEST_F(InspectorPersistentOutlineTest, InlineElementOverTwoLines) {
  SetBodyInnerHTML(R"HTML(
    <style>body { margin: 0; font: 10px/20px Ahem; width: 100px }</style>
    <span id="target">XXXXXXXX XXXXXXXX</span>
  )HTML");
  ASSERT_TRUE(Outlines().Set("selected", GetElementById("target"), LineStyle()));
  ASSERT_EQ(1u, PaintOutlines().size());
  const auto& geometry = Outlines().outlines()[0]->geometry();
  ASSERT_EQ(1u, geometry.size());
  EXPECT_EQ(2u, geometry[0].rects.size());
}

// A node in a same-process iframe is painted by the main frame's agent, in
// the iframe's own property tree state.
TEST_F(InspectorPersistentOutlineTest, NodeInASameProcessIframe) {
  SetBodyInnerHTML(R"HTML(
    <style>body { margin: 0 }</style>
    <iframe style="width: 300px; height: 200px; border: 0"></iframe>
  )HTML");
  SetChildFrameHTML(R"HTML(
    <style>body { margin: 0 }</style>
    <div style="height: 500px"></div>
    <div id="target" style="width: 100px; height: 50px"></div>
    <div style="height: 2000px"></div>
  )HTML");
  UpdateAllLifecyclePhasesForTest();
  Element* target = ChildDocument().getElementById(AtomicString("target"));
  ASSERT_TRUE(target);
  ASSERT_TRUE(Outlines().Set("selected", target, LineStyle()));

  Vector<PaintedChunk> chunks = PaintOutlines();
  ASSERT_EQ(1u, chunks.size());
  const PropertyTreeStateOrAlias target_state =
      target->GetLayoutObject()->FirstFragment().LocalBorderBoxProperties();
  EXPECT_EQ(&target_state.Transform().Unalias(), chunks[0].transform);
  EXPECT_EQ(&target_state.Clip().Unalias(), chunks[0].clip);
  EXPECT_EQ(gfx::Rect(-2, 498, 104, 54), chunks[0].bounds);
}

}  // namespace blink
