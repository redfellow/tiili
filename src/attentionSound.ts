import knock from "./attention-knock.wav";

let audio: HTMLAudioElement | undefined;

/** Play the knock without layering it over another knock in this window. */
export function playAttentionSound(): void {
  audio ??= new Audio(knock);
  void audio.play().catch(() => undefined);
}
