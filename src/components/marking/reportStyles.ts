import type { CSSProperties } from 'react'

// Shared by the per-project report (StudentReportModal) and the overall report.

export function levelLabel(pct: number): string {
  if (pct >= 85) return 'Demonstrates Mastery'
  if (pct >= 65) return 'Demonstrates Understanding'
  if (pct >= 45) return 'Demonstrates Some Understanding'
  return 'Needs Improvement'
}

export const S: Record<string, CSSProperties> = {
  page:        { fontFamily: 'system-ui, -apple-system, sans-serif', color: '#111', background: 'white' },
  header:      { background: '#111', padding: '18px 28px' },
  headerRow:   { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' },
  headerLabel: { color: 'rgba(255,255,255,0.45)', fontSize: 8, fontWeight: 600, letterSpacing: '0.18em', textTransform: 'uppercase', margin: '0 0 5px' },
  headerName:  { color: 'white', fontSize: 22, fontWeight: 800, margin: 0, lineHeight: 1.15 },
  headerRight: { textAlign: 'right' },
  headerBrand: { color: 'rgba(255,255,255,0.35)', fontSize: 8, letterSpacing: '0.1em', textTransform: 'uppercase', margin: '0 0 3px' },
  headerDate:  { color: 'rgba(255,255,255,0.65)', fontSize: 10, margin: 0 },
  meta:        { background: '#f5f5f5', borderBottom: '1px solid #ddd', padding: '16px 28px', display: 'flex', gap: 36, flexWrap: 'wrap' },
  metaLabel:   { fontSize: 8, color: '#999', textTransform: 'uppercase', letterSpacing: '0.14em', fontWeight: 700, margin: '0 0 4px' },
  metaValue:   { fontSize: 16, fontWeight: 600, color: '#222', margin: 0 },
  tableWrap:   { padding: '18px 28px 16px' },
  tableHead:   { display: 'flex', background: '#333', borderRadius: '4px 4px 0 0', padding: '10px 16px', gap: 8 },
  th:          { fontSize: 9, fontWeight: 700, color: '#ccc', textTransform: 'uppercase', letterSpacing: '0.14em' },
  rowEven:     { background: 'white',   borderLeft: '1px solid #e0e0e0', borderRight: '1px solid #e0e0e0', borderBottom: '1px solid #ebebeb' },
  rowOdd:      { background: '#f9f9f9', borderLeft: '1px solid #e0e0e0', borderRight: '1px solid #e0e0e0', borderBottom: '1px solid #ebebeb' },
  rowCells:    { display: 'flex', padding: '16px 16px 12px', gap: 8, alignItems: 'center' },
  critName:    { fontSize: 14, fontWeight: 600, color: '#111', margin: 0 },
  critDesc:    { fontSize: 11, color: '#888', margin: '3px 0 0' },
  feedbackWrap:{ padding: '0 28px 0 16px', marginBottom: 14 },
  feedbackLabel:{ fontSize: 9, fontWeight: 700, color: '#999', textTransform: 'uppercase', letterSpacing: '0.14em', margin: '0 0 4px' },
  feedbackText:{ fontFamily: "'C33handwriting', sans-serif", fontSize: 22, color: '#333', lineHeight: 1.8, margin: 0, textTransform: 'uppercase', letterSpacing: '0.02em', wordSpacing: '0.14em' },
  taFeedbackText:{ fontFamily: "'C33handwriting', sans-serif", fontSize: 22, color: '#555', lineHeight: 1.8, margin: 0, textTransform: 'uppercase', letterSpacing: '0.02em', wordSpacing: '0.14em', borderLeft: '2px solid #ddd', paddingLeft: 10 },
  overall:     { borderLeft: '1px solid #e0e0e0', borderRight: '1px solid #e0e0e0', borderBottom: '1px solid #e0e0e0', borderRadius: '0 0 4px 4px', background: '#f5f5f5', borderTop: '2px solid #333', padding: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' },
  improvement: { padding: '0 28px 18px' },
  improvementInner: { borderTop: '2px solid #111', paddingTop: 14 },
  improvementTitle: { fontSize: 9, fontWeight: 700, color: '#555', textTransform: 'uppercase' as const, letterSpacing: '0.14em', margin: '0 0 10px' },
  improvementLine: { borderBottom: '1px solid #d0d0d0', height: 32 },
  dualMarkers: { borderTop: '1px solid #ebebeb', padding: '10px 28px', background: '#fafafa', display: 'flex', gap: 32, flexWrap: 'wrap' },
  footer:      { borderTop: '1px solid #ebebeb', padding: '8px 28px', display: 'flex', justifyContent: 'space-between' },
  footerText:  { fontSize: 8, color: '#bbb', margin: 0 },
}
