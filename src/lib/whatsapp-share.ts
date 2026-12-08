import {
  DestinationRouteAnalysis,
  formatEtaDuration,
} from '@/lib/route-planner';
import { STATUS_META } from '@/lib/status-styles';
import { Corridor } from '@/types/traffic';

function getAppUrl(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }
  return 'https://jamfree.app';
}

export function openWhatsAppShare(text: string): void {
  const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
  window.open(url, '_blank', 'noopener,noreferrer');
}

export function buildRouteWhatsAppMessage(
  destinationName: string,
  analysis: DestinationRouteAnalysis,
): string {
  const appUrl = getAppUrl();
  const statusText = analysis.hasJam
    ? analysis.overallStatus === 'jammed'
      ? 'Jam Ahead'
      : 'Slow Traffic'
    : 'Clear Road';
  const eta = formatEtaDuration(analysis.etaMinutes);

  const lines = [
    `*JamFree Live Route Alert*`,
    `To: *${destinationName}* (${analysis.roadDistanceKm.toFixed(1)} km • ~${eta})`,
    `Status: *${statusText}* — ${analysis.statusHeadline}`,
  ];

  const topBypass = analysis.alternativeRoads[0];
  if (analysis.hasJam && topBypass) {
    const saved =
      analysis.timeSavedMinutes > 0
        ? ` (save ~${analysis.timeSavedMinutes} min)`
        : '';
    lines.push(
      `Smart Bypass: *${topBypass.corridor.name}* (~${formatEtaDuration(topBypass.etaMinutes)})${saved}`,
    );
  }

  lines.push(`Check live Kampala traffic & bypasses on JamFree: ${appUrl}`);
  return lines.join('\n');
}

export function buildCorridorWhatsAppMessage(
  corridor: Corridor,
  corridorMap: Map<string, Corridor>,
): string {
  const appUrl = getAppUrl();
  const statusLabel = STATUS_META[corridor.status].label;

  const lines = [
    `*JamFree Live Alert*`,
    `*${corridor.name}* (${corridor.segment}) is currently *${statusLabel}*.`,
  ];

  if (corridor.causeReason) {
    lines.push(`Info: ${corridor.causeReason}`);
  }

  const firstBypass = corridor.bypasses[0];
  if (
    (corridor.status === 'slow' || corridor.status === 'jammed') &&
    firstBypass
  ) {
    const target = corridorMap.get(firstBypass.corridorId);
    const bypassLabel = target ? ` (${STATUS_META[target.status].label})` : '';
    lines.push(
      `Suggested Bypass: *${firstBypass.name}*${bypassLabel} — ${firstBypass.hint}`,
    );
  }

  lines.push(`Live Kampala traffic & smart bypasses: ${appUrl}`);
  return lines.join('\n');
}
