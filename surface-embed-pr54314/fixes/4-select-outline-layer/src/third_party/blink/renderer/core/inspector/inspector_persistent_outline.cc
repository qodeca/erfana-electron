// Copyright 2026 The Chromium Authors
// Use of this source code is governed by a BSD-style license that can be
// found in the LICENSE file.

#include "third_party/blink/renderer/core/inspector/inspector_persistent_outline.h"

#include <algorithm>
#include <cmath>
#include <optional>
#include <utility>

#include "third_party/blink/renderer/core/display_lock/display_lock_utilities.h"
#include "third_party/blink/renderer/core/dom/document.h"
#include "third_party/blink/renderer/core/dom/node.h"
#include "third_party/blink/renderer/core/frame/local_frame.h"
#include "third_party/blink/renderer/core/frame/local_frame_view.h"
#include "third_party/blink/renderer/core/layout/geometry/physical_rect.h"
#include "third_party/blink/renderer/core/layout/layout_object.h"
#include "third_party/blink/renderer/core/layout/outline_type.h"
#include "third_party/blink/renderer/core/page/chrome_client.h"
#include "third_party/blink/renderer/core/page/page.h"
#include "third_party/blink/renderer/core/paint/fragment_data.h"
#include "third_party/blink/renderer/core/paint/fragment_data_iterator.h"
#include "third_party/blink/renderer/platform/geometry/float_rounded_rect.h"
#include "third_party/blink/renderer/platform/graphics/graphics_context.h"
#include "third_party/blink/renderer/platform/graphics/paint/display_item.h"
#include "third_party/blink/renderer/platform/graphics/paint/drawing_recorder.h"
#include "third_party/blink/renderer/platform/graphics/paint/effect_paint_property_node.h"
#include "third_party/blink/renderer/platform/graphics/paint/geometry_mapper.h"
#include "third_party/blink/renderer/platform/graphics/paint/paint_controller.h"
#include "third_party/blink/renderer/platform/graphics/paint/property_tree_state.h"
#include "third_party/blink/renderer/platform/graphics/paint/scoped_display_item_fragment.h"
#include "third_party/blink/renderer/platform/graphics/paint/transform_paint_property_node.h"
#include "ui/gfx/geometry/rect_conversions.h"
#include "ui/gfx/geometry/rect_f.h"
#include "ui/gfx/geometry/transform.h"
#include "ui/gfx/geometry/transform_util.h"

namespace blink {

namespace {

// The outline reuses the frame overlay's drawing type with its own display
// item client, so no new DisplayItem::Type is needed. Ids stay unique because
// an id is (client, type, fragment).
constexpr DisplayItem::Type kOutlineDisplayItemType = DisplayItem::kFrameOverlay;

// How much one local unit of |transform|'s space is magnified on screen:
// device emulation, pinch zoom and CSS transforms together. Scroll offsets
// are translations and do not count.
float ScaleToScreen(const TransformPaintPropertyNodeOrAlias& transform) {
  const gfx::Transform to_root = GeometryMapper::SourceToDestinationProjection(
      transform, TransformPaintPropertyNode::Root());
  const gfx::Vector2dF scale =
      gfx::ComputeTransform2dScaleComponents(to_root, 1.f);
  const float uniform = std::sqrt(std::abs(scale.x() * scale.y()));
  if (!std::isfinite(uniform) || uniform < 0.01f) {
    return 1.f;
  }
  return uniform;
}

// Keeps float noise from an animating transform from reading as a change.
float Quantize(float value) {
  return std::round(value * 256.f) / 256.f;
}

}  // namespace

InspectorPersistentOutline::InspectorPersistentOutline(
    const String& id,
    Node* node,
    const InspectorPersistentOutlineStyle& style)
    : id_(id), node_(node), style_(style) {}

void InspectorPersistentOutline::Reset(
    Node* node,
    const InspectorPersistentOutlineStyle& style) {
  if (node_ == node && style_ == style) {
    return;
  }
  node_ = node;
  style_ = style;
  Invalidate();
}

const LayoutObject* InspectorPersistentOutline::PaintableLayoutObject(
    const LocalFrame& local_root) const {
  const Node* node = node_.Get();
  if (!node || !node->isConnected()) {
    return nullptr;
  }
  // The paint controller belongs to |local_root|: a node of another local
  // frame tree (or of a detached document) has no place in it.
  const LocalFrame* frame = node->GetDocument().GetFrame();
  if (!frame || &frame->LocalFrameRoot() != &local_root) {
    return nullptr;
  }
  const LayoutObject* object = node->GetLayoutObject();
  if (!object) {
    return nullptr;
  }
  // A throttled frame or a locked subtree has stale fragments and paint
  // properties, and its content is not painted either.
  const LocalFrameView* view = object->GetFrameView();
  if (!view || view->ShouldThrottleRendering()) {
    return nullptr;
  }
  if (DisplayLockUtilities::LockedAncestorPreventingPaint(*object)) {
    return nullptr;
  }
  return object;
}

void InspectorPersistentOutline::ForEachFragment(
    const LocalFrame& local_root,
    float dip_scale,
    base::FunctionRef<void(wtf_size_t,
                           const FragmentData&,
                           const FragmentGeometry&)> callback) const {
  const LayoutObject* object = PaintableLayoutObject(local_root);
  if (!object) {
    return;
  }
  wtf_size_t index = 0;
  for (AccompaniedFragmentIterator iterator(*object); !iterator.IsDone();
       ++index) {
    const FragmentData* fragment = iterator.GetFragmentData();
    // The rects are in the fragment's paint offset space, which is the space
    // of its LocalBorderBoxProperties(). This also advances |iterator|.
    const Vector<PhysicalRect> rects = object->CollectOutlineRectsAndAdvance(
        OutlineType::kDontIncludeBlockInkOverflow, iterator);
    FragmentGeometry geometry;
    for (const PhysicalRect& rect : rects) {
      const gfx::Rect snapped = ToPixelSnappedRect(rect);
      if (!snapped.IsEmpty()) {
        geometry.rects.push_back(snapped);
      }
    }
    if (geometry.rects.empty()) {
      continue;
    }
    geometry.unit = Quantize(
        dip_scale /
        ScaleToScreen(fragment->LocalBorderBoxProperties().Transform()));
    callback(index, *fragment, geometry);
  }
}

bool InspectorPersistentOutline::UpdatePrePaint(const LocalFrame& local_root,
                                                float dip_scale,
                                                bool hidden) {
  Vector<FragmentGeometry> geometry;
  if (!hidden) {
    ForEachFragment(local_root, dip_scale,
                    [&geometry](wtf_size_t, const FragmentData&,
                                const FragmentGeometry& fragment_geometry) {
                      geometry.push_back(fragment_geometry);
                    });
  }
  if (geometry == geometry_) {
    return false;
  }
  geometry_ = std::move(geometry);
  Invalidate();
  return true;
}

void InspectorPersistentOutline::Paint(GraphicsContext& context,
                                       const LocalFrame& local_root,
                                       float dip_scale) const {
  PaintController& paint_controller = context.GetPaintController();
  ForEachFragment(
      local_root, dip_scale,
      [&](wtf_size_t index, const FragmentData& fragment,
          const FragmentGeometry& geometry) {
        const float unit = geometry.unit;
        const float line = std::max(style_.line_width, 0.f) * unit;
        const bool has_line =
            line > 0 && !style_.line_color.IsFullyTransparent();
        const bool has_fill = !style_.fill_color.IsFullyTransparent();

        gfx::RectF bounds;
        for (const gfx::Rect& rect : geometry.rects) {
          gfx::RectF box(rect);
          if (has_line && !style_.inset) {
            box.Outset(line);
          }
          bounds.Union(box);
        }
        // The badge belongs to the node's first box only.
        std::optional<gfx::RectF> bubble;
        if (style_.has_bubble && index == 0 && style_.bubble_size > 0) {
          gfx::PointF origin(geometry.rects.front().origin());
          origin.Offset(style_.bubble_offset.x() * unit,
                        style_.bubble_offset.y() * unit);
          bubble.emplace(origin, gfx::SizeF(style_.bubble_size * unit,
                                            style_.bubble_size * unit));
          bounds.Union(*bubble);
        }

        // The node's own transform, scroll and clip, so the compositor moves
        // and clips the outline with the node's content; the root effect, so
        // the node's opacity, filters and blend modes leave the outline
        // alone. This is what LinkHighlightImpl::Paint() does for the tap
        // highlight, and like RecordForeignLayer() it changes the chunk
        // properties without a chunk id: the chunk takes the id of its first
        // display item, which carries the fragment index.
        PropertyTreeState state = fragment.LocalBorderBoxProperties().Unalias();
        state.SetEffect(EffectPaintPropertyNode::Root());
        const PropertyTreeStateOrAlias previous_state =
            paint_controller.CurrentPaintChunkProperties();
        paint_controller.UpdateCurrentPaintChunkProperties(state);
        {
          ScopedDisplayItemFragment scoped_fragment(context, index);
          if (!DrawingRecorder::UseCachedDrawingIfPossible(
                  context, *this, kOutlineDisplayItemType)) {
            DrawingRecorder recorder(context, *this, kOutlineDisplayItemType,
                                     gfx::ToEnclosingRect(bounds));
            const AutoDarkMode auto_dark_mode = AutoDarkMode::Disabled();
            for (const gfx::Rect& rect : geometry.rects) {
              const gfx::RectF box(rect);
              if (has_fill) {
                context.FillRect(box, style_.fill_color, auto_dark_mode);
              }
              if (!has_line) {
                continue;
              }
              gfx::RectF outer = box;
              gfx::RectF inner = box;
              if (style_.inset) {
                inner.Inset(line);
              } else {
                outer.Outset(line);
              }
              if (inner.IsEmpty()) {
                context.FillRect(outer, style_.line_color, auto_dark_mode);
              } else {
                context.FillDRRect(FloatRoundedRect(outer),
                                   FloatRoundedRect(inner), style_.line_color,
                                   auto_dark_mode);
              }
            }
            if (bubble) {
              context.FillRect(*bubble, style_.bubble_color, auto_dark_mode);
              // Three square dots in a row, centred: at the default size of
              // 20 they are 4 wide with a gap of 3.
              const float dot = bubble->width() / 5;
              const float gap = bubble->width() * 3 / 20;
              const float row = 3 * dot + 2 * gap;
              const float y = bubble->y() + (bubble->height() - dot) / 2;
              float x = bubble->x() + (bubble->width() - row) / 2;
              for (int i = 0; i < 3; ++i, x += dot + gap) {
                context.FillRect(gfx::RectF(x, y, dot, dot),
                                 style_.bubble_dot_color, auto_dark_mode);
              }
            }
          }
        }
        paint_controller.UpdateCurrentPaintChunkProperties(previous_state);
      });
}

void InspectorPersistentOutline::Trace(Visitor* visitor) const {
  visitor->Trace(node_);
  DisplayItemClient::Trace(visitor);
}

InspectorPersistentOutlines::InspectorPersistentOutlines(LocalFrame& local_root)
    : local_root_(&local_root) {}

bool InspectorPersistentOutlines::Set(
    const String& id,
    Node* node,
    const InspectorPersistentOutlineStyle& style) {
  auto it = std::find_if(
      outlines_.begin(), outlines_.end(),
      [&id](const Member<InspectorPersistentOutline>& outline) {
        return outline->id() == id;
      });
  if (it != outlines_.end()) {
    (*it)->Reset(node, style);
  } else {
    if (outlines_.size() >= kMaxOutlines) {
      return false;
    }
    outlines_.push_back(
        MakeGarbageCollected<InspectorPersistentOutline>(id, node, style));
  }
  ScheduleRepaint();
  return true;
}

bool InspectorPersistentOutlines::Remove(const String& id) {
  auto it = std::find_if(
      outlines_.begin(), outlines_.end(),
      [&id](const Member<InspectorPersistentOutline>& outline) {
        return outline->id() == id;
      });
  if (it == outlines_.end()) {
    return false;
  }
  outlines_.erase(it);
  ScheduleRepaint();
  return true;
}

void InspectorPersistentOutlines::Clear() {
  if (outlines_.empty()) {
    return;
  }
  outlines_.clear();
  ScheduleRepaint();
}

void InspectorPersistentOutlines::SetHidden(bool hidden) {
  if (hidden_ == hidden) {
    return;
  }
  hidden_ = hidden;
  ScheduleRepaint();
}

void InspectorPersistentOutlines::UpdatePrePaint() {
  if (outlines_.empty()) {
    return;
  }
  // A node that has been collected can never come back: forget its outline.
  // A node that is only detached, or has no box for now, keeps its entry and
  // is outlined again when it gets a box.
  const wtf_size_t size_before = outlines_.size();
  outlines_.erase(
      std::remove_if(outlines_.begin(), outlines_.end(),
                     [](const Member<InspectorPersistentOutline>& outline) {
                       return !outline->GetNode();
                     }),
      outlines_.end());
  bool changed = outlines_.size() != size_before;

  const float dip_scale = DipScale();
  for (const auto& outline : outlines_) {
    changed |= outline->UpdatePrePaint(*local_root_, dip_scale, hidden_);
  }
  if (changed) {
    if (LocalFrameView* view = local_root_->View()) {
      // Paint runs later in this same lifecycle update and reads the flag.
      view->SetVisualViewportOrOverlayNeedsRepaint();
    }
  }
}

void InspectorPersistentOutlines::Paint(GraphicsContext& context) const {
  if (hidden_) {
    return;
  }
  const float dip_scale = DipScale();
  for (const auto& outline : outlines_) {
    outline->Paint(context, *local_root_, dip_scale);
  }
}

float InspectorPersistentOutlines::DipScale() const {
  Page* page = local_root_->GetPage();
  if (!page) {
    return 1.f;
  }
  return page->GetChromeClient().WindowToViewportScalar(local_root_.Get(),
                                                        1.0f);
}

void InspectorPersistentOutlines::ScheduleRepaint() {
  LocalFrameView* view = local_root_->View();
  Page* page = local_root_->GetPage();
  if (!view || !page) {
    return;
  }
  view->SetVisualViewportOrOverlayNeedsRepaint();
  page->GetChromeClient().ScheduleAnimation(view);
}

void InspectorPersistentOutlines::Trace(Visitor* visitor) const {
  visitor->Trace(local_root_);
  visitor->Trace(outlines_);
}

}  // namespace blink
