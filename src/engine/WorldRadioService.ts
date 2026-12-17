import { CITY_LIST, getCityDefinition, type CityId, type GameMode, type RadioStationInfo, type RegionBiomeId, type WeatherMode } from './types';
import { DiegeticAudioEngine } from './WeatherAndAudio';

const BIOME_STREAMS: Record<RegionBiomeId, string> = {
  mediterranean: 'https://ice1.somafm.com/groovesalad-128-mp3',
  europe_north: 'https://ice1.somafm.com/dronezone-128-mp3',
  latin_tropical: 'https://ice1.somafm.com/bossa-128-mp3',
  latin_andean: 'https://ice1.somafm.com/illstreet-128-mp3',
  north_america: 'https://ice1.somafm.com/lush-128-mp3',
  east_asia: 'https://ice1.somafm.com/spacestation-128-mp3',
  southeast_asia: 'https://ice1.somafm.com/beatblender-128-mp3',
  middle_east_arid: 'https://ice1.somafm.com/suburbsofgoa-128-mp3',
  africa_savanna: 'https://ice1.somafm.com/suburbsofgoa-128-mp3',
  oceania_coastal: 'https://ice1.somafm.com/groovesalad-128-mp3',
};

function extractFrequency(stationLabel: string): string {
  const m = stationLabel.match(/\d+(?:\.\d+)?\s*FM/i);
  return m ? m[0].toUpperCase() : '98.0 FM';
}

export const WORLD_RADIO_STATIONS: RadioStationInfo[] = CITY_LIST.map((c) => ({
  id: c.id,
  city: c.name,
  country: c.country,
  name: c.radioStation.replace(/\s*\d+(?:\.\d+)?\s*FM/i, '').trim() || c.radioStation,
  frequency: extractFrequency(c.radioStation),
  genre: c.radioGenre,
  lat: c.lat,
  lon: c.lon,
  streamUrl: BIOME_STREAMS[c.regionBiome] ?? BIOME_STREAMS.mediterranean,
  isLiveStream: false,
}));

export class WorldRadioService {
  private synthFallback = new DiegeticAudioEngine();
  private enabled = false;
  private activeIndex = 0;
  private autoGeoEnabled = true;

  public getCurrentStation(): RadioStationInfo {
    const base = WORLD_RADIO_STATIONS[this.activeIndex] ?? WORLD_RADIO_STATIONS[0];
    return {
      ...base,
      isLiveStream: this.enabled,
    };
  }

  public setEnabled(on: boolean): void {
    this.enabled = on;
    this.synthFallback.setEnabled(on);
  }

  public cycleStation(delta: 1 | -1): void {
    this.autoGeoEnabled = false;
    this.activeIndex =
      (this.activeIndex + delta + WORLD_RADIO_STATIONS.length) % WORLD_RADIO_STATIONS.length;
    const station = WORLD_RADIO_STATIONS[this.activeIndex];
    if (station) {
      this.synthFallback.updateState(station.id, 'CLEAR', 'ORBITAL');
    }
  }

  public tuneToCity(cityId: CityId): void {
    this.autoGeoEnabled = true;
    const idx = WORLD_RADIO_STATIONS.findIndex((s) => s.id === cityId);
    if (idx >= 0) {
      this.activeIndex = idx;
      return;
    }
    const cityDef = getCityDefinition(cityId);
    this.tuneByGeoCoordinate(cityDef.lat, cityDef.lon);
  }

  public tuneByGeoCoordinate(lat: number, lon: number): void {
    if (!this.autoGeoEnabled) return;
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < WORLD_RADIO_STATIONS.length; i++) {
      const s = WORLD_RADIO_STATIONS[i];
      const d = (s.lat - lat) ** 2 + (s.lon - lon) ** 2;
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    this.activeIndex = bestIdx;
  }

  public updateContext(cityId: CityId, weather: WeatherMode, mode: GameMode): void {
    this.synthFallback.updateState(cityId, weather, mode);
  }

  public dispose(): void {
    this.synthFallback.dispose();
  }
}
