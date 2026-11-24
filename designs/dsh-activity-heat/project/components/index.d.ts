// Type definitions for DSH Activity Heat design system bundle (window.DSHActivityHeat)

export type HeatTone = 'cold' | 'stale' | 'recent' | 'active' | 'warm' | 'hot';
export type SessionStatus = 'running' | 'approval' | 'plan' | 'question' | 'done' | 'idle';

export interface HeatDotProps { level?: number; pulse?: boolean; }
export interface StatusDotProps { status?: SessionStatus; label?: string; sub?: string; }
export interface HeatMeterProps { level?: number; pct?: number; vertical?: boolean; }
export interface MetricStatProps { value: string | number; unit?: string; label?: string; tone?: 'warn' | 'error'; small?: boolean; }
export interface BadgeProps { text: string; tone?: 'brand' | 'count' | 'neutral'; }
export interface SegmentedControlProps { items: Array<string | { value: string; label: string }>; value: string; }
export interface FilterChipProps { label: string; active?: boolean; count?: number; dot?: boolean; tone?: HeatTone; }
export interface TooltipProps { html?: string; text?: string; }
export interface SessionCardProps {
  title: string; workspace?: string; status?: SessionStatus; level?: number;
  time?: string; badge?: string; subagent?: string; prompt?: string;
  cache?: number; context?: number; rounds?: number; steps?: number; tokens?: number | string; duration?: string;
}
export interface WorkspaceCardProps {
  title: string; level?: number; count?: number; rounds?: number; steps?: number;
  tokens?: number | string; cache?: number; context?: number; duration?: string;
  time?: string; rank?: number; running?: boolean; status?: SessionStatus;
}

export interface DSHActivityHeat {
  version: string;
  constants: { HEAT_TONES: HeatTone[]; HEAT_ALPHA: number[]; LEVEL_LABEL: Record<HeatTone, string> };
  helpers: {
    heatLevel(ms: number): number;
    heatToneOf(level: number): HeatTone;
    fmtNum(n: number): string;
    fmtRelative(ms: number): string;
  };
  components: {
    HeatDot(p: HeatDotProps): string;
    StatusDot(p: StatusDotProps): string;
    HeatMeter(p: HeatMeterProps): string;
    MetricStat(p: MetricStatProps): string;
    Badge(p: BadgeProps): string;
    SegmentedControl(p: SegmentedControlProps): string;
    FilterChip(p: FilterChipProps): string;
    Tooltip(p: TooltipProps): string;
    SessionCard(p: SessionCardProps): string;
    WorkspaceCard(p: WorkspaceCardProps): string;
  };
}
declare global { interface Window { DSHActivityHeat: DSHActivityHeat; } }
