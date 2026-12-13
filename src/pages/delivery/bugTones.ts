import { STATUS_TONES } from "@/lib/statusTones";

export const priorityStyles: Record<string, string> = {
  p0_critical: STATUS_TONES.danger,
  p1_high:     STATUS_TONES.warning,
  p2_medium:   STATUS_TONES.info,
  p3_low:      STATUS_TONES.neutral,
};
export const priorityLabels: Record<string, string> = {
  p0_critical: "P0 Critical", p1_high: "P1 High",
  p2_medium: "P2 Medium",    p3_low:  "P3 Low",
};
export const statusStyles: Record<string, string> = {
  open:        STATUS_TONES.danger,
  in_progress: STATUS_TONES.warning,
  fixed:       STATUS_TONES.success,
  retest:      STATUS_TONES.info,
  closed:      STATUS_TONES.neutral,
  wont_fix:    STATUS_TONES.neutral,
};
