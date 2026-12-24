/**
 * Where somebody is, once they press a button for it and their browser has
 * asked them. What went wrong comes back as a sentence for the page to finish.
 *
 * The browser only asks because Permissions-Policy in server/_core/security.ts
 * says geolocation=(self). Until 2026-12-24 it said geolocation=(), and five
 * buttons ("Use my current location" on /apply among them) failed for everybody.
 */
export function whereAmI(digits = 4): Promise<{ lat: number; lng: number }> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error("This browser can't tell where you are."));
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ lat: Number(coords.latitude.toFixed(digits)), lng: Number(coords.longitude.toFixed(digits)) }),
      (e) => reject(new Error(e.code === 1 ? "Location is off for this site in your browser." : "Your device couldn't find where you are.")),
      { timeout: 15_000, maximumAge: 10 * 60_000 },
    );
  });
}
