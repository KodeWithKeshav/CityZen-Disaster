import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { getEvidenceStateMeta } from '../../utils/evidenceState';

/**
 * Renders one of the 4 evidence-provenance states (reported -> ai_assessed
 * -> corroborated -> human_reviewed). Mirrors the web app's
 * EvidenceStateBadge.jsx -- see its module doc for why these must never be
 * visually conflated into a single "verified" look.
 */
export default function EvidenceStateBadge({ state, size = 'sm' }) {
  const meta = getEvidenceStateMeta(state);
  const isLarge = size === 'lg';
  return (
    <View style={[styles.badge, { backgroundColor: meta.bgColor }, isLarge && styles.badgeLg]}>
      <Text style={[styles.text, { color: meta.color }, isLarge && styles.textLg]}>{meta.label.toUpperCase()}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    alignSelf: 'flex-start',
  },
  badgeLg: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 },
  text: { fontSize: 10, fontWeight: '700', letterSpacing: 0.4 },
  textLg: { fontSize: 12 },
});
