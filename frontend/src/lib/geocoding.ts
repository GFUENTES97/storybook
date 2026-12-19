export interface PlaceSuggestion {
  label: string;
  sublabel: string;
  lat: number;
  lng: number;
}

interface PhotonFeature {
  geometry?: { coordinates?: [number, number] };
  properties?: {
    name?: string;
    city?: string;
    state?: string;
    country?: string;
  };
}

export async function searchPlaces(query: string): Promise<PlaceSuggestion[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(trimmed)}&limit=5`;
  const resp = await fetch(url);
  if (!resp.ok) return [];

  const data = (await resp.json()) as { features?: PhotonFeature[] };
  const results: PlaceSuggestion[] = [];
  for (const feat of data.features ?? []) {
    const coords = feat.geometry?.coordinates;
    if (!coords || coords.length < 2) continue;
    const props = feat.properties ?? {};
    const label = props.name || props.city || props.country || trimmed;
    const parts = [props.city, props.state, props.country].filter(
      (v): v is string => Boolean(v && v !== label)
    );
    results.push({
      label,
      sublabel: parts.join(", "),
      lng: coords[0],
      lat: coords[1],
    });
  }
  return results;
}
