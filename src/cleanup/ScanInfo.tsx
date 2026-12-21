/** Ce que l'analyse a vu : nombre de photos, durée, photos laissées de côté, où ont tourné les modèles. */
import { T, duration, num, shortTime } from '../i18n';
import type { ScanResult } from '../analysis/scan';

export function ScanInfo({ result, names, count }: { result: ScanResult; names: string[]; count: number }) {
  const skipped = result.unreadable + result.unsupported + result.videos;
  return (
    <>
      <p className="muted small scan-info">
        <strong data-testid="analyzed">{T.home.analyzed(num(count))}</strong> {T.results.elapsed(duration(result.seconds), result.analyzed)}{' '}
        {names.length > 1 && <>{T.results.inFolders(names.join(', '))} </>}
        {skipped > 0 && <> {T.results.skipped(result.unreadable, result.unsupported, result.videos)}</>}
        {result.device && <> {result.device === 'native' ? (result.similarChip ? T.results.deviceChip : T.results.deviceNative(result.nativeThreads)) : T.results.device(result.device === 'webgpu')}</>}
        {result.similarMs !== undefined && <span data-testid="similar-speed"> {T.results.perPhoto(shortTime(result.similarMs))}</span>}
        {result.clipDevice && <> {result.clipDevice === 'native' ? (result.clipChip ? T.results.clipDeviceChip : T.results.clipDeviceNative(result.nativeThreads)) : T.results.clipDevice(result.clipDevice === 'webgpu')}</>}
        {result.clipMs !== undefined && <span data-testid="clip-speed"> {T.results.perPhoto(shortTime(result.clipMs))}</span>}
      </p>
      {result.modelError && (
        <p className="error" role="alert">
          {T.results.modelError}
        </p>
      )}
      {result.clipError && (
        <p className="error" role="alert">
          {T.results.clipError}
        </p>
      )}
    </>
  );
}
