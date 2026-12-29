import React, { useMemo, useRef, useState } from 'react';
import {
  Image,
  LayoutChangeEvent,
  PanResponder,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import Svg, { Circle, Line } from 'react-native-svg';
import { ThemeColors } from '../theme/colors';
import { AppLanguage, rtlRow } from '../theme/typography';
import { DirectoryEmployee } from '../types/zenhr';
import { buildOrgTree, OrgTreeNode as TreeNode } from '../services/orgTreeService';

/**
 * Variant A — classic branching org tree (approved mockup orgtree-a.png).
 * Root centred on top, direct reports branch side-by-side as columns, and
 * each manager's team stacks vertically under them on a spine connector
 * (keeps 100–200 people navigable on a phone). Pan + pinch-zoom, Fit pill,
 * "+N more reports" expand/collapse chips, search highlight, tap for detail.
 * Arabic: the whole tree mirrors (RTL-correct), names/titles use Arabic
 * fields when the API provides them.
 */

const BIG_W = 176;
const BIG_H = 142;
const COMPACT_W = 184;
const COMPACT_H = 68;
const H_GAP = 18;
const BUS_GAP = 38;
const STACK_GAP = 12;
const CHIP_H = 36;
const VISIBLE_REPORTS = 3;

const AVATAR_COLORS = [
  '#0891B2', '#6366F1', '#EC4899', '#F59E0B', '#10B981',
  '#8B5CF6', '#3B82F6', '#F43F5E', '#14B8A6', '#EAB308',
];

interface Placement {
  node: TreeNode;
  x: number;
  y: number;
  w: number;
  h: number;
  depth: number;
  big: boolean;
}

interface ChipPlacement {
  parentId: string;
  x: number;
  y: number;
  w: number;
  hidden: number;
  expanded: boolean;
}

interface Segment { x1: number; y1: number; x2: number; y2: number }
interface Dot { x: number; y: number }

interface LayoutResult {
  placements: Placement[];
  chips: ChipPlacement[];
  segments: Segment[];
  dots: Dot[];
  width: number;
  height: number;
}

interface OrgTreeViewProps {
  directory: DirectoryEmployee[];
  colors: ThemeColors;
  lang: AppLanguage;
}

export const OrgTreeView: React.FC<OrgTreeViewProps> = ({ directory, colors, lang }) => {
  const isRTL = lang === 'ar';
  const [query, setQuery] = useState('');
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [expandedAll, setExpandedAll] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<DirectoryEmployee | null>(null);
  const [viewport, setViewport] = useState({ w: 0, h: 0 });
  const [scale, setScale] = useState(1);
  const [tx, setTx] = useState(0);
  const [ty, setTy] = useState(0);
  const fittedRef = useRef(false);
  const gestureRef = useRef({
    startTx: 0, startTy: 0, startScale: 1, startDist: 0, startCx: 0, startCy: 0,
  });
  const stateRef = useRef({ tx: 0, ty: 0, scale: 1 });
  stateRef.current = { tx, ty, scale };

  const roots = useMemo(() => buildOrgTree(directory), [directory]);

  const q = query.trim().toLowerCase();
  const matchIds = useMemo(() => {
    if (!q) return null;
    const ids = new Set<string>();
    directory.forEach((emp) => {
      const hay = `${emp.name} ${emp.nameAr ?? ''} ${emp.title} ${emp.department}`.toLowerCase();
      if (hay.includes(q)) ids.add(emp.id);
    });
    return ids;
  }, [directory, q]);

  // Ancestors of search matches are force-expanded so matches are visible.
  const forcedOpen = useMemo(() => {
    const open = new Set<string>();
    if (!matchIds) return open;
    const walk = (node: TreeNode): boolean => {
      let hit = matchIds.has(node.emp.id);
      node.children.forEach((c) => { if (walk(c)) hit = true; });
      if (hit) open.add(node.emp.id);
      return hit;
    };
    roots.forEach(walk);
    return open;
  }, [roots, matchIds]);

  const layout = useMemo<LayoutResult>(() => {
    const placements: Placement[] = [];
    const chips: ChipPlacement[] = [];
    const segments: Segment[] = [];
    const dots: Dot[] = [];

    const visibleChildren = (node: TreeNode, depth: number): TreeNode[] => {
      if (collapsed.has(node.emp.id) && !forcedOpen.has(node.emp.id)) return [];
      if (
        depth >= 1 &&
        node.children.length > VISIBLE_REPORTS &&
        !expandedAll.has(node.emp.id) &&
        !forcedOpen.has(node.emp.id)
      ) {
        return node.children.slice(0, VISIBLE_REPORTS);
      }
      return node.children;
    };

    const place = (node: TreeNode, x: number, y: number, depth: number): { w: number; h: number } => {
      const big = depth === 0 || (depth === 1 && node.children.length > 0);
      const cardW = big ? BIG_W : COMPACT_W;
      const cardH = big ? BIG_H : COMPACT_H;
      const kids = visibleChildren(node, depth);
      const hidden = node.children.length - kids.length;
      const isCollapsed = collapsed.has(node.emp.id) && node.children.length > 0;
      const showChip =
        node.children.length > 0 &&
        (hidden > 0 || isCollapsed || (depth >= 1 && expandedAll.has(node.emp.id) && node.children.length > VISIBLE_REPORTS));

      if (kids.length === 0) {
        placements.push({ node, x, y, w: cardW, h: cardH, depth, big });
        let h = cardH;
        if (showChip) {
          chips.push({ parentId: node.emp.id, x, y: y + cardH + 10, w: cardW, hidden, expanded: false });
          h += 10 + CHIP_H;
        }
        return { w: cardW, h };
      }

      if (depth === 0) {
        // Horizontal branching: children side by side under the root.
        const childY = y + cardH + BUS_GAP;
        const sizes: { w: number; h: number }[] = [];
        let cursorX = x;
        const markP = placements.length;
        const markC = chips.length;
        const markS = segments.length;
        const markD = dots.length;
        kids.forEach((kid) => {
          const size = place(kid, cursorX, childY, depth + 1);
          sizes.push(size);
          cursorX += size.w + H_GAP;
        });
        const kidsW = cursorX - H_GAP - x;
        const totalW = Math.max(cardW, kidsW);
        const shift = (totalW - kidsW) / 2;
        if (shift !== 0) {
          placements.slice(markP).forEach((p) => { p.x += shift; });
          chips.slice(markC).forEach((c) => { c.x += shift; });
          segments.slice(markS).forEach((s) => { s.x1 += shift; s.x2 += shift; });
          dots.slice(markD).forEach((d) => { d.x += shift; });
        }
        const cardX = x + (totalW - cardW) / 2;
        placements.push({ node, x: cardX, y, w: cardW, h: cardH, depth, big });
        const parentCx = cardX + cardW / 2;
        const busY = y + cardH + BUS_GAP / 2;
        segments.push({ x1: parentCx, y1: y + cardH, x2: parentCx, y2: busY });
        const childCenters = kids.map((kid) => {
          const p = placements.find((pl) => pl.node === kid);
          return p ? p.x + p.w / 2 : parentCx;
        });
        if (childCenters.length > 1) {
          segments.push({
            x1: Math.min(...childCenters), y1: busY,
            x2: Math.max(...childCenters), y2: busY,
          });
        }
        childCenters.forEach((cx) => {
          segments.push({ x1: cx, y1: busY, x2: cx, y2: childY });
          dots.push({ x: cx, y: busY });
        });
        const kidsH = Math.max(...sizes.map((s) => s.h));
        return { w: totalW, h: cardH + BUS_GAP + kidsH };
      }

      // Stacked reports: team column under the manager on a spine.
      placements.push({ node, x, y, w: cardW, h: cardH, depth, big });
      const spineX = x + 12;
      const childX = x + 24;
      let cursorY = y + cardH + 16;
      let maxChildW = 0;
      const childMids: number[] = [];
      kids.forEach((kid) => {
        const size = place(kid, childX, cursorY, depth + 1);
        maxChildW = Math.max(maxChildW, size.w);
        childMids.push(cursorY + COMPACT_H / 2);
        cursorY += size.h + STACK_GAP;
      });
      cursorY -= STACK_GAP;
      segments.push({ x1: spineX, y1: y + cardH, x2: spineX, y2: childMids[childMids.length - 1] });
      childMids.forEach((midY) => {
        segments.push({ x1: spineX, y1: midY, x2: childX, y2: midY });
        dots.push({ x: spineX, y: midY });
      });
      let totalH = cursorY - y;
      if (showChip) {
        chips.push({
          parentId: node.emp.id, x: childX, y: cursorY + 10, w: COMPACT_W,
          hidden, expanded: hidden === 0,
        });
        totalH += 10 + CHIP_H;
      }
      return { w: Math.max(cardW, 24 + maxChildW), h: totalH };
    };

    let forestX = 0;
    let forestH = 0;
    roots.forEach((root) => {
      const size = place(root, forestX, 0, 0);
      forestX += size.w + H_GAP * 2;
      forestH = Math.max(forestH, size.h);
    });
    const width = Math.max(0, forestX - H_GAP * 2);

    if (isRTL && width > 0) {
      placements.forEach((p) => { p.x = width - p.x - p.w; });
      chips.forEach((c) => { c.x = width - c.x - c.w; });
      segments.forEach((s) => { s.x1 = width - s.x1; s.x2 = width - s.x2; });
      dots.forEach((d) => { d.x = width - d.x; });
    }
    return { placements, chips, segments, dots, width, height: forestH };
  }, [roots, collapsed, expandedAll, forcedOpen, isRTL]);

  const fit = (vw: number, vh: number) => {
    if (!vw || !vh || !layout.width || !layout.height) return;
    const s = Math.min((vw - 24) / layout.width, vh / layout.height, 1);
    setScale(s);
    setTx((vw - layout.width * s) / 2);
    setTy(14);
  };

  const onViewportLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setViewport({ w: width, h: height });
    if (!fittedRef.current && width > 0) {
      fittedRef.current = true;
      fit(width, height);
    }
  };

  const zoomBy = (factor: number) => {
    const ns = Math.min(2.5, Math.max(0.15, scale * factor));
    const cx = viewport.w / 2;
    const cy = viewport.h / 2;
    setTx(cx - ((cx - tx) * ns) / scale);
    setTy(cy - ((cy - ty) * ns) / scale);
    setScale(ns);
  };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_e, g) =>
        Math.abs(g.dx) > 6 || Math.abs(g.dy) > 6,
      onPanResponderGrant: (e) => {
        const touches = e.nativeEvent.touches;
        gestureRef.current = {
          startTx: stateRef.current.tx, startTy: stateRef.current.ty,
          startScale: stateRef.current.scale,
          startDist: touches.length === 2
            ? Math.hypot(
                touches[0].pageX - touches[1].pageX,
                touches[0].pageY - touches[1].pageY)
            : 0,
          startCx: touches.length === 2
            ? (touches[0].pageX + touches[1].pageX) / 2 : touches[0]?.pageX ?? 0,
          startCy: touches.length === 2
            ? (touches[0].pageY + touches[1].pageY) / 2 : touches[0]?.pageY ?? 0,
        };
      },
      onPanResponderMove: (e, g) => {
        const touches = e.nativeEvent.touches;
        const start = gestureRef.current;
        if (touches.length === 2 && start.startDist > 0) {
          const dist = Math.hypot(
            touches[0].pageX - touches[1].pageX,
            touches[0].pageY - touches[1].pageY);
          const ns = Math.min(2.5, Math.max(0.15, (start.startScale * dist) / start.startDist));
          setScale(ns);
          setTx(start.startTx + g.dx);
          setTy(start.startTy + g.dy);
        } else {
          setTx(start.startTx + g.dx);
          setTy(start.startTy + g.dy);
        }
      },
    }),
  ).current;

  const toggleChip = (chip: ChipPlacement) => {
    if (chip.expanded) {
      setExpandedAll((prev) => { const n = new Set(prev); n.delete(chip.parentId); return n; });
    } else if (collapsed.has(chip.parentId)) {
      setCollapsed((prev) => { const n = new Set(prev); n.delete(chip.parentId); return n; });
    } else {
      setExpandedAll((prev) => new Set(prev).add(chip.parentId));
    }
  };

  const avatarColor = (emp: DirectoryEmployee) => {
    let hash = 0;
    for (let i = 0; i < emp.name.length; i += 1) hash = (hash * 31 + emp.name.charCodeAt(i)) >>> 0;
    return AVATAR_COLORS[hash % AVATAR_COLORS.length];
  };

  const statusColor = (emp: DirectoryEmployee) =>
    emp.status === 'On Leave' ? '#F59E0B' : emp.status === 'Remote' ? '#38BDF8' : '#10B981';

  const displayName = (emp: DirectoryEmployee) => (isRTL && emp.nameAr ? emp.nameAr : emp.name);
  const displayTitle = (emp: DirectoryEmployee) => (isRTL && emp.titleAr ? emp.titleAr : emp.title);
  const displayDept = (emp: DirectoryEmployee) =>
    isRTL && emp.departmentAr ? emp.departmentAr : emp.department;

  const renderAvatar = (emp: DirectoryEmployee, size: number) => (
    <View>
      {emp.avatarUrl ? (
        <Image
          source={{ uri: emp.avatarUrl }}
          style={{ width: size, height: size, borderRadius: size / 2 }}
        />
      ) : (
        <View
          style={[
            styles.avatar,
            { width: size, height: size, borderRadius: size / 2, backgroundColor: avatarColor(emp) },
          ]}
        >
          <Text style={[styles.avatarText, { fontSize: size * 0.36 }]}>{emp.avatarInitials}</Text>
        </View>
      )}
      <View
        style={[
          styles.statusDot,
          { backgroundColor: statusColor(emp), borderColor: colors.surface },
        ]}
      />
    </View>
  );

  if (directory.length === 0) {
    return (
      <View style={styles.emptyWrap}>
        <Feather name="users" size={36} color={colors.textMuted} />
        <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
          {isRTL ? 'لا يوجد موظفون في مساحة العمل الحالية.' : 'No team members loaded for this workspace.'}
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      {/* Search */}
      <View
        style={[
          styles.searchBar,
          rtlRow(isRTL),
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <Feather name="search" size={16} color={colors.textMuted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={isRTL ? 'ابحث عن شخص…' : 'Search people…'}
          placeholderTextColor={colors.textMuted}
          style={[
            styles.searchInput,
            { color: colors.textPrimary, textAlign: isRTL ? 'right' : 'left' },
          ]}
          returnKeyType="search"
        />
        {matchIds ? (
          <Text style={[styles.matchCount, { color: colors.accent }]}>
            {matchIds.size} {isRTL ? 'نتيجة' : 'found'}
          </Text>
        ) : (
          <Text style={[styles.matchCount, { color: colors.textMuted }]}>
            {directory.length} {isRTL ? 'شخص' : 'people'}
          </Text>
        )}
      </View>

      {/* Canvas */}
      <View style={styles.viewport} onLayout={onViewportLayout} {...panResponder.panHandlers}>
        <View
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            width: layout.width,
            height: layout.height,
            transform: [{ translateX: tx }, { translateY: ty }, { scale }],
            transformOrigin: 'top left',
          } as object}
        >
          <Svg
            width={layout.width}
            height={layout.height}
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          >
            {layout.segments.map((s, i) => (
              <Line
                key={`s-${i}`}
                x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2}
                stroke={colors.accent}
                strokeOpacity={colors.isDark ? 0.55 : 0.45}
                strokeWidth={1.6}
              />
            ))}
            {layout.dots.map((d, i) => (
              <Circle key={`d-${i}`} cx={d.x} cy={d.y} r={3.4} fill={colors.accent} />
            ))}
          </Svg>

          {layout.placements.map((p) => {
            const emp = p.node.emp;
            const dimmed = matchIds !== null && !matchIds.has(emp.id);
            const highlighted = matchIds !== null && matchIds.has(emp.id);
            const reports = p.node.children.length;
            return (
              <TouchableOpacity
                key={emp.id}
                activeOpacity={0.85}
                onPress={() => setSelected(emp)}
                style={[
                  styles.card,
                  {
                    left: p.x, top: p.y, width: p.w, height: p.h,
                    backgroundColor: colors.surface,
                    borderColor: highlighted ? colors.accent : colors.border,
                    borderWidth: highlighted ? 2 : 1,
                    opacity: dimmed ? 0.35 : 1,
                    shadowColor: colors.shadow,
                  },
                ]}
              >
                {p.big ? (
                  <View style={styles.bigInner}>
                    {renderAvatar(emp, 52)}
                    <Text
                      numberOfLines={1}
                      style={[styles.bigName, { color: colors.textPrimary }]}
                    >
                      {displayName(emp)}
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={[styles.bigTitle, { color: colors.textSecondary }]}
                    >
                      {displayTitle(emp)}
                    </Text>
                    <View style={[styles.badge, { backgroundColor: colors.accentSoft }]}>
                      <Text style={[styles.badgeText, { color: colors.accent }]}>
                        {reports > 0
                          ? isRTL
                            ? `${reports} تقارير`
                            : `${reports} reports`
                          : displayDept(emp)}
                      </Text>
                    </View>
                  </View>
                ) : (
                  <View style={[styles.compactInner, rtlRow(isRTL)]}>
                    {renderAvatar(emp, 42)}
                    <View style={{ flex: 1 }}>
                      <Text
                        numberOfLines={1}
                        style={[styles.compactName, { color: colors.textPrimary }]}
                      >
                        {displayName(emp)}
                      </Text>
                      <Text
                        numberOfLines={1}
                        style={[styles.compactTitle, { color: colors.textSecondary }]}
                      >
                        {displayTitle(emp)}
                      </Text>
                      {reports > 0 ? (
                        <Text style={[styles.compactReports, { color: colors.accent }]}>
                          {isRTL ? `${reports} تقارير` : `${reports} reports`}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                )}
              </TouchableOpacity>
            );
          })}

          {layout.chips.map((chip) => (
            <TouchableOpacity
              key={`chip-${chip.parentId}`}
              activeOpacity={0.85}
              onPress={() => toggleChip(chip)}
              style={[
                styles.chip,
                {
                  left: chip.x, top: chip.y, width: chip.w, height: CHIP_H,
                  backgroundColor: colors.surfaceSubtle,
                  borderColor: colors.border,
                },
              ]}
            >
              <Text style={[styles.chipText, { color: colors.accent }]}>
                {chip.expanded
                  ? isRTL ? 'عرض أقل' : 'Show less'
                  : isRTL
                    ? `+ ${chip.hidden} تقارير أخرى`
                    : `+ ${chip.hidden} more reports`}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Zoom / Fit pill */}
        <View
          style={[
            styles.zoomPill,
            { backgroundColor: colors.surface, borderColor: colors.border, shadowColor: colors.shadow },
          ]}
        >
          <TouchableOpacity onPress={() => zoomBy(1 / 1.25)} style={styles.zoomBtn} accessibilityLabel="Zoom out">
            <Feather name="minus" size={16} color={colors.textPrimary} />
          </TouchableOpacity>
          <Text style={[styles.zoomLabel, { color: colors.textPrimary }]}>
            {Math.round(scale * 100)}%
          </Text>
          <TouchableOpacity onPress={() => zoomBy(1.25)} style={styles.zoomBtn} accessibilityLabel="Zoom in">
            <Feather name="plus" size={16} color={colors.textPrimary} />
          </TouchableOpacity>
          <View style={[styles.zoomDivider, { backgroundColor: colors.border }]} />
          <TouchableOpacity
            onPress={() => fit(viewport.w, viewport.h)}
            style={styles.fitBtn}
            accessibilityLabel="Fit tree to screen"
          >
            <Text style={[styles.fitText, { color: colors.accent }]}>
              {isRTL ? 'ملاءمة' : 'Fit'}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Selected person detail */}
        {selected ? (
          <View
            style={[
              styles.detailCard,
              {
                backgroundColor: colors.surfaceElevated,
                borderColor: colors.border,
                shadowColor: colors.shadow,
              },
            ]}
          >
            <View style={[styles.detailHeader, rtlRow(isRTL)]}>
              {renderAvatar(selected, 46)}
              <View style={{ flex: 1 }}>
                <Text numberOfLines={1} style={[styles.detailName, { color: colors.textPrimary }]}>
                  {displayName(selected)}
                </Text>
                <Text numberOfLines={1} style={[styles.detailTitle, { color: colors.textSecondary }]}>
                  {displayTitle(selected)} • {displayDept(selected)}
                </Text>
              </View>
              <TouchableOpacity onPress={() => setSelected(null)} accessibilityLabel="Close">
                <Feather name="x" size={18} color={colors.textMuted} />
              </TouchableOpacity>
            </View>
            <View style={[styles.detailRow, rtlRow(isRTL)]}>
              <Feather name="mail" size={13} color={colors.accent} />
              <Text numberOfLines={1} style={[styles.detailValue, { color: colors.textPrimary }]}>
                {selected.email}
              </Text>
            </View>
            {selected.phone ? (
              <View style={[styles.detailRow, rtlRow(isRTL)]}>
                <Feather name="phone" size={13} color={colors.accent} />
                <Text style={[styles.detailValue, { color: colors.textPrimary }]}>
                  {selected.phone}
                </Text>
              </View>
            ) : null}
            <View style={[styles.detailRow, rtlRow(isRTL)]}>
              <Feather name="map-pin" size={13} color={colors.accent} />
              <Text style={[styles.detailValue, { color: colors.textPrimary }]}>
                {selected.location} • {selected.status}
              </Text>
            </View>
          </View>
        ) : null}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  emptyWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 24 },
  emptyText: { fontSize: 13, textAlign: 'center' },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginTop: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 14,
    borderWidth: 1,
  },
  searchInput: { flex: 1, fontSize: 14, padding: 0 },
  matchCount: { fontSize: 11, fontWeight: '700' },
  viewport: { flex: 1, overflow: 'hidden' },
  card: {
    position: 'absolute',
    borderRadius: 16,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.14,
    shadowRadius: 8,
    elevation: 3,
  },
  bigInner: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 10 },
  bigName: { fontSize: 15, fontWeight: '800', marginTop: 4 },
  bigTitle: { fontSize: 12 },
  badge: { borderRadius: 9, paddingHorizontal: 9, paddingVertical: 3, marginTop: 3 },
  badgeText: { fontSize: 11, fontWeight: '800' },
  compactInner: {
    flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12,
  },
  compactName: { fontSize: 13.5, fontWeight: '800' },
  compactTitle: { fontSize: 11.5, marginTop: 1 },
  compactReports: { fontSize: 10.5, fontWeight: '700', marginTop: 1 },
  avatar: { alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#FFFFFF', fontWeight: '800' },
  statusDot: {
    position: 'absolute', right: -1, bottom: -1,
    width: 11, height: 11, borderRadius: 6, borderWidth: 2,
  },
  chip: {
    position: 'absolute',
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipText: { fontSize: 12.5, fontWeight: '800' },
  zoomPill: {
    position: 'absolute',
    bottom: 18,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 22,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 5,
    gap: 4,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.18,
    shadowRadius: 10,
    elevation: 5,
  },
  zoomBtn: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  zoomLabel: { fontSize: 13, fontWeight: '800', minWidth: 44, textAlign: 'center' },
  zoomDivider: { width: 1, height: 20 },
  fitBtn: { paddingHorizontal: 12, height: 32, alignItems: 'center', justifyContent: 'center' },
  fitText: { fontSize: 13, fontWeight: '800' },
  detailCard: {
    position: 'absolute',
    left: 16, right: 16, bottom: 70,
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
    gap: 7,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.2,
    shadowRadius: 14,
    elevation: 6,
  },
  detailHeader: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  detailName: { fontSize: 15, fontWeight: '800' },
  detailTitle: { fontSize: 12, marginTop: 1 },
  detailRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  detailValue: { fontSize: 12.5, flexShrink: 1 },
});
