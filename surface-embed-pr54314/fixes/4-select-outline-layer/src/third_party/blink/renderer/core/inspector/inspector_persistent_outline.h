// Copyright 2026 The Chromium Authors
// Use of this source code is governed by a BSD-style license that can be
// found in the LICENSE file.

#ifndef THIRD_PARTY_BLINK_RENDERER_CORE_INSPECTOR_INSPECTOR_PERSISTENT_OUTLINE_H_
#define THIRD_PARTY_BLINK_RENDERER_CORE_INSPECTOR_INSPECTOR_PERSISTENT_OUTLINE_H_

#include "base/functional/function_ref.h"
#include "third_party/blink/renderer/core/core_export.h"
#include "third_party/blink/renderer/platform/graphics/color.h"
#include "third_party/blink/renderer/platform/graphics/paint/display_item_client.h"
#include "third_party/blink/renderer/platform/heap/collection_support/heap_vector.h"
#include "third_party/blink/renderer/platform/heap/garbage_collected.h"
#include "third_party/blink/renderer/platform/heap/member.h"
#include "third_party/blink/renderer/platform/wtf/text/wtf_string.h"
#include "third_party/blink/renderer/platform/wtf/vector.h"
#include "ui/gfx/geometry/rect.h"
#include "ui/gfx/geometry/vector2d_f.h"

namespace blink {

class FragmentData;
class GraphicsContext;
class LayoutObject;
class LocalFrame;
class Node;

// How one persistent outline looks. Lengths are device-independent pixels as
// seen on screen: the painter divides out every scale between the element and
// the screen, so a line stays the same width under page zoom, pinch zoom,
// device emulation and CSS transforms.
struct CORE_EXPORT InspectorPersistentOutlineStyle {
  Color line_color = Color::kTransparent;
  Color fill_color = Color::kTransparent;
  float line_width = 2.f;
  // The line goes just outside the box by default; inside it when set.
  bool inset = false;

  // An optional square badge with three dots, painted only (it takes no
  // input). |bubble_offset| is from the top left corner of the element's
  // first box to the badge's top left corner.
  bool has_bubble = false;
  gfx::Vector2dF bubble_offset;
  float bubble_size = 20.f;
  Color bubble_color = Color::kTransparent;
  Color bubble_dot_color = Color::kTransparent;

  bool operator==(const InspectorPersistentOutlineStyle&) const = default;
};

// One outline around one node, painted as ordinary display items in the
// node's own property tree state (its transform, scroll and clip nodes), and
// under the root effect. Because the items share the node's scroll
// translation, the compositor moves them together with the node's content in
// the same frame, with no main-thread round trip; nothing is added to the
// DOM, to style, to hit testing or to the accessibility tree.
class CORE_EXPORT InspectorPersistentOutline final
    : public GarbageCollected<InspectorPersistentOutline>,
      public DisplayItemClient {
 public:
  // What is painted for one FragmentData of the node, in that fragment's
  // local paint space.
  struct FragmentGeometry {
    Vector<gfx::Rect> rects;
    // Local units per device-independent pixel on screen.
    float unit = 1.f;

    bool operator==(const FragmentGeometry&) const = default;
  };

  InspectorPersistentOutline(const String& id,
                             Node*,
                             const InspectorPersistentOutlineStyle&);

  const String& id() const { return id_; }
  Node* GetNode() const { return node_.Get(); }
  const InspectorPersistentOutlineStyle& style() const { return style_; }
  void Reset(Node*, const InspectorPersistentOutlineStyle&);

  // Reads the node's geometry after pre-paint. Returns true, and invalidates
  // this display item client, when what Paint() draws has changed.
  bool UpdatePrePaint(const LocalFrame& local_root,
                      float dip_scale,
                      bool hidden);
  void Paint(GraphicsContext&,
             const LocalFrame& local_root,
             float dip_scale) const;

  // The geometry read by the last UpdatePrePaint(); empty when nothing is
  // painted (no box, removed node, throttled frame, display lock, hidden).
  const Vector<FragmentGeometry>& geometry() const { return geometry_; }

  // DisplayItemClient.
  String DebugName() const override { return "InspectorPersistentOutline"; }

  void Trace(Visitor*) const override;

 private:
  const LayoutObject* PaintableLayoutObject(const LocalFrame& local_root) const;
  void ForEachFragment(
      const LocalFrame& local_root,
      float dip_scale,
      base::FunctionRef<void(wtf_size_t index,
                             const FragmentData&,
                             const FragmentGeometry&)>) const;

  String id_;
  WeakMember<Node> node_;
  InspectorPersistentOutlineStyle style_;
  Vector<FragmentGeometry> geometry_;
};

// The persistent outlines of one local frame root, in paint order (the first
// one set is painted first, so later ones sit on top).
class CORE_EXPORT InspectorPersistentOutlines final
    : public GarbageCollected<InspectorPersistentOutlines> {
 public:
  // More than a handful is a caller bug; the cap bounds the per-frame work.
  static constexpr wtf_size_t kMaxOutlines = 32;

  explicit InspectorPersistentOutlines(LocalFrame& local_root);

  // Adds the outline, or replaces the one with the same id in place.
  // Returns false when the cap is reached.
  bool Set(const String& id, Node*, const InspectorPersistentOutlineStyle&);
  bool Remove(const String& id);
  void Clear();

  // Hidden outlines are kept but not painted (for a screenshot).
  void SetHidden(bool);
  bool hidden() const { return hidden_; }

  bool IsEmpty() const { return outlines_.empty(); }
  const HeapVector<Member<InspectorPersistentOutline>>& outlines() const {
    return outlines_;
  }

  // Called by the overlay agent from the local root's lifecycle update:
  // after the pre-paint tree walk, and after the frame contents are painted.
  void UpdatePrePaint();
  void Paint(GraphicsContext&) const;

  void Trace(Visitor*) const;

 private:
  float DipScale() const;
  void ScheduleRepaint();

  Member<LocalFrame> local_root_;
  HeapVector<Member<InspectorPersistentOutline>> outlines_;
  bool hidden_ = false;
};

}  // namespace blink

#endif  // THIRD_PARTY_BLINK_RENDERER_CORE_INSPECTOR_INSPECTOR_PERSISTENT_OUTLINE_H_
