import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

/** App-local Android plugin (SlipSharePlugin.java): images shared to Me2 from other apps. */
interface SlipSharePlugin {
  take(): Promise<{ path?: string; mimeType?: string }>;
  addListener(event: 'slipShared', listener: () => void): Promise<PluginListenerHandle>;
}
const SlipShare = registerPlugin<SlipSharePlugin>('SlipShare');

export const slipShareSupported = () => Capacitor.getPlatform() === 'android';

/** The slip image shared to the app, if one is waiting (each share is handed out once). */
export async function takeSharedSlip(): Promise<File | undefined> {
  if (!slipShareSupported()) return undefined;
  const { path, mimeType } = await SlipShare.take();
  if (!path) return undefined;
  const blob = await (await fetch(Capacitor.convertFileSrc(path))).blob();
  return new File([blob], path.split('/').pop() ?? 'slip', { type: mimeType || blob.type });
}

/** Calls `listener` whenever an image is shared while the app is running. Returns an unsubscribe. */
export async function onSlipShared(listener: () => void): Promise<() => void> {
  if (!slipShareSupported()) return () => {};
  const handle = await SlipShare.addListener('slipShared', listener);
  return () => {
    handle.remove();
  };
}
