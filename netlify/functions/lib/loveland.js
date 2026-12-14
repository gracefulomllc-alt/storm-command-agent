// Good Knight's office is in Loveland. Closer places rank higher; big hail still counts.
export const LOVELAND = { lat: 40.3978, lon: -105.075, name: "Loveland" };

export function milesBetween(lat1, lon1, lat2, lon2) {
  const R = 3958.8, rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export const milesFromLoveland = (lat, lon) => Math.round(milesBetween(LOVELAND.lat, LOVELAND.lon, lat, lon));

// Up to +4 points at the office, fading to 0 at 120 miles (about Pueblo). Hail points run roughly 1 to 13.
export const nearBonus = (miles) => Math.round(4 * Math.max(0, 1 - miles / 120) * 10) / 10;
