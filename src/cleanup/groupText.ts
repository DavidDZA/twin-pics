import { T, dateTime, dayRange } from '../i18n';
import type { PhotoInfo } from '../analysis/pairs';
import type { Group } from './groups';

/** Quand : la date de la première photo du groupe ; pour une sortie déjà triée, ses jours. */
export function groupWhen(group: Group, photos: PhotoInfo[]): string {
  if (group.back?.folder) return dayRange(group.back.from, group.back.to);
  const { time } = photos[group.members[0]];
  return time ? dateTime(time) : T.group.noDate;
}
