/** ¿Es una zona horaria IANA que este Node conoce? («Europe/Madrid» sí; «Marte/Olimpo» no). */
export function validTimeZone(tz: string): boolean {
  try {
    return !!Intl.DateTimeFormat("es", { timeZone: tz }).resolvedOptions().timeZone;
  } catch {
    return false;
  }
}
