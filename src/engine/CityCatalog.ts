import type {
  CityDefinition,
  CityId,
  ContinentId,
  FacadeStyle,
  LandmarkArchetype,
  RegionBiomeId,
  SkylineTier,
} from './types';

export const CONTINENT_LABELS: Record<'all' | ContinentId, string> = {
  all: 'Todas',
  americas: 'América',
  europe: 'Europa',
  asia_mideast: 'Asia / OM',
  africa: 'África',
  oceania: 'Oceanía',
};

const BIOME_PALETTES: Record<RegionBiomeId, CityDefinition['palette']> = {
  mediterranean: {
    ground: 0x454a3a,
    road: 0x262b35,
    facadePrimary: 0xdcc7a8,
    facadeSecondary: 0xc49a79,
    facadeAccent: 0xa45b43,
    water: 0x185c78,
    foliage: 0x3f6f42,
    windowGlow: 0xffd08a,
  },
  europe_north: {
    ground: 0x36423a,
    road: 0x222832,
    facadePrimary: 0xb9c2cd,
    facadeSecondary: 0x8d97a6,
    facadeAccent: 0x8f4e3d,
    water: 0x1b4b66,
    foliage: 0x376643,
    windowGlow: 0xffd89c,
  },
  latin_tropical: {
    ground: 0x455e3d,
    road: 0x2a2f39,
    facadePrimary: 0xe7d6bc,
    facadeSecondary: 0xd9af84,
    facadeAccent: 0xe06d53,
    water: 0x0d768f,
    foliage: 0x2a8a4b,
    windowGlow: 0xffe099,
  },
  latin_andean: {
    ground: 0x4b533c,
    road: 0x282d37,
    facadePrimary: 0xcfc2b0,
    facadeSecondary: 0xa88267,
    facadeAccent: 0xc2593f,
    water: 0x1d5b75,
    foliage: 0x3f7844,
    windowGlow: 0xffd494,
  },
  north_america: {
    ground: 0x313a36,
    road: 0x1f242d,
    facadePrimary: 0x8a99ad,
    facadeSecondary: 0x5d6c80,
    facadeAccent: 0xd97706,
    water: 0x1b4560,
    foliage: 0x3a6f43,
    windowGlow: 0xffd58f,
  },
  east_asia: {
    ground: 0x2c343d,
    road: 0x1d232c,
    facadePrimary: 0x9aaec4,
    facadeSecondary: 0x62778f,
    facadeAccent: 0x38bdf8,
    water: 0x183d58,
    foliage: 0x3d734f,
    windowGlow: 0x9be7ff,
  },
  southeast_asia: {
    ground: 0x38523a,
    road: 0x222933,
    facadePrimary: 0xbcd0dc,
    facadeSecondary: 0x7b98aa,
    facadeAccent: 0x14b8a6,
    water: 0x0f6b7d,
    foliage: 0x268249,
    windowGlow: 0xa7f3d0,
  },
  middle_east_arid: {
    ground: 0x6e5c45,
    road: 0x2e2d32,
    facadePrimary: 0xe4d5bc,
    facadeSecondary: 0xc4a47c,
    facadeAccent: 0xf59e0b,
    water: 0x116c82,
    foliage: 0x4b7444,
    windowGlow: 0xffe49e,
  },
  africa_savanna: {
    ground: 0x5d573b,
    road: 0x2a2b32,
    facadePrimary: 0xd9c2a3,
    facadeSecondary: 0xb38862,
    facadeAccent: 0xd96b38,
    water: 0x165e78,
    foliage: 0x45753d,
    windowGlow: 0xffd185,
  },
  oceania_coastal: {
    ground: 0x3a523e,
    road: 0x222831,
    facadePrimary: 0xb7c9d9,
    facadeSecondary: 0x7e97ad,
    facadeAccent: 0x0ea5e9,
    water: 0x0d6e8f,
    foliage: 0x317a4d,
    windowGlow: 0xbbe6ff,
  },
};

function makeCity(
  id: string,
  name: string,
  country: string,
  lat: number,
  lon: number,
  utcOffset: number,
  continent: ContinentId,
  regionBiome: RegionBiomeId,
  facadeStyle: FacadeStyle,
  skylineTier: SkylineTier,
  landmarkArchetype: LandmarkArchetype,
  coastSide: CityDefinition['coastSide'],
  radioStation: string,
  radioGenre: string,
  landmarkName: string,
  districtNames: [string, string, string, string, string],
  transitModes: string[],
  climateBiasK: number,
  featured = false
): CityDefinition {
  return {
    id,
    name,
    country,
    lat,
    lon,
    utcOffset,
    continent,
    regionBiome,
    facadeStyle,
    skylineTier,
    landmarkArchetype,
    hasCoastline: coastSide !== 'none',
    coastSide,
    radioStation,
    radioGenre,
    palette: { ...BIOME_PALETTES[regionBiome] },
    landmarkName,
    districtNames,
    transitModes,
    climateBiasK,
    featured,
  };
}

export const GLOBAL_CITY_CATALOG: CityDefinition[] = [
  // ======================== AMÉRICA ========================
  makeCity(
    'santo_domingo',
    'Santo Domingo',
    'República Dominicana',
    18.4861,
    -69.9312,
    -4,
    'americas',
    'latin_tropical',
    'tropical',
    'midrise',
    'rotunda',
    'south',
    'Brisa Caribe 102.1 FM',
    'Marimba Tropical & Son',
    'Malecón del Caribe & Zona Colonial',
    ['Zona Colonial', 'Malecón Caribe', 'Gazcue', 'Ciudad Nueva', 'Cuenca Alta'],
    ['Metro', 'Tranvía Costero', 'Ferries'],
    6.5,
    true
  ),
  makeCity(
    'new_york',
    'Nueva York',
    'EE. UU.',
    40.7128,
    -74.006,
    -5,
    'americas',
    'north_america',
    'metro',
    'highrise',
    'bridge_tower',
    'west',
    'Hudson Velvet 93.9 FM',
    'Rhodes & Soul Metropolitano',
    'Midtown & Puente del Hudson',
    ['Midtown Core', 'Upper East', 'Chelsea Norte', 'SoHo Histórico', 'West Side Hudson'],
    ['Metro 24h', 'Tren Regional', 'Ferries Fluviales'],
    0.5,
    true
  ),
  makeCity(
    'mexico_city',
    'Ciudad de México',
    'México',
    19.4326,
    -99.1332,
    -6,
    'americas',
    'latin_andean',
    'classic',
    'midrise',
    'rotunda',
    'none',
    'Reforma Sonora 105.7 FM',
    'Bolero & Indie Urbano',
    'Paseo de la Reforma & Chapultepec',
    ['Centro Histórico', 'Bosque Chapultepec', 'Polanco Norte', 'Roma-Condesa', 'Valle Alto'],
    ['Metrobús', 'Cablebús', 'Tren Suburbano'],
    3.5
  ),
  makeCity(
    'bogota',
    'Bogotá',
    'Colombia',
    4.711,
    -74.0721,
    -5,
    'americas',
    'latin_andean',
    'classic',
    'midrise',
    'arch',
    'none',
    'Andes Cívica 96.9 FM',
    'Bambuco Acústico & Electrónica',
    'La Candelaria & Cerros Orientales',
    ['La Candelaria', 'Chapinero Alto', 'Usaquén Norte', 'Teusaquillo', 'Reserva Cerros'],
    ['TransMilenio', 'Ciclovía', 'Cable Aéreo'],
    -1.0
  ),
  makeCity(
    'buenos_aires',
    'Buenos Aires',
    'Argentina',
    -34.6037,
    -58.3816,
    -3,
    'americas',
    'mediterranean',
    'classic',
    'midrise',
    'rotunda',
    'east',
    'Plata Nocturna 95.1 FM',
    'Tango Nuevo & Jazz Rioplatense',
    'Puerto Madero & Avenida 9 de Julio',
    ['San Nicolás', 'Puerto Madero', 'Palermo Norte', 'San Telmo', 'Reserva Ecológica'],
    ['Subte', 'Tren Mitre', 'Catamarán'],
    2.2
  ),
  makeCity(
    'sao_paulo',
    'São Paulo',
    'Brasil',
    -23.5505,
    -46.6333,
    -3,
    'americas',
    'latin_tropical',
    'metro',
    'highrise',
    'tower',
    'none',
    'Paulista Wave 101.3 FM',
    'MPB & Bossa Electrónica',
    'Avenida Paulista & Parque Ibirapuera',
    ['Avenida Paulista', 'Parque Ibirapuera', 'Pinheiros', 'Vila Madalena', 'Represa Guarapiranga'],
    ['Metrô', 'CPTM Expreso', 'Corredor Bici'],
    4.5
  ),
  makeCity(
    'rio_de_janeiro',
    'Río de Janeiro',
    'Brasil',
    -22.9068,
    -43.1729,
    -3,
    'americas',
    'latin_tropical',
    'tropical',
    'midrise',
    'bridge_tower',
    'south',
    'Copacabana 100.5 FM',
    'Samba & Bossa Nova',
    'Bahía de Guanabara & Copacabana',
    ['Centro Carioca', 'Botafogo', 'Flamengo Norte', 'Copacabana', 'Tijuca Reserva'],
    ['VLT Tranvía', 'Metrô', 'Barcas Bahía'],
    6.2
  ),
  makeCity(
    'lima',
    'Lima',
    'Perú',
    -12.0464,
    -77.0428,
    -5,
    'americas',
    'latin_andean',
    'tropical',
    'midrise',
    'rotunda',
    'west',
    'Pacífico Sur 99.1 FM',
    'Criolla Moderna & Fusión',
    'Malecón de Miraflores & Plaza Mayor',
    ['Centro Histórico', 'Barranco', 'San Isidro', 'Miraflores Costa', 'Acantilado Verde'],
    ['Metro Lima', 'Metropolitano', 'Paseo Costero'],
    3.4
  ),
  makeCity(
    'santiago',
    'Santiago',
    'Chile',
    -33.4489,
    -70.6693,
    -4,
    'americas',
    'latin_andean',
    'metro',
    'highrise',
    'tower',
    'none',
    'Cordillera 94.5 FM',
    'Folk Andino & Synth',
    'Costanera & Parque Metropolitano',
    ['Santiago Centro', 'Providencia', 'Bellavista', 'Lastarria', 'Cajón del Maipo'],
    ['Metro Automático', 'Tren Nos', 'Teleférico'],
    1.8
  ),
  makeCity(
    'toronto',
    'Toronto',
    'Canadá',
    43.6532,
    -79.3832,
    -5,
    'americas',
    'north_america',
    'modern',
    'highrise',
    'tower',
    'south',
    'Ontario Harbour 97.7 FM',
    'Indie Canadiense & Ambiental',
    'Torre CN & Frente del Lago Ontario',
    ['Downtown Core', 'Distillery District', 'Queen West', 'Harbourfront', 'High Park'],
    ['Tranvía TTC', 'GO Transit', 'Ferries Islas'],
    -1.2
  ),
  makeCity(
    'los_angeles',
    'Los Ángeles',
    'EE. UU.',
    34.0522,
    -118.2437,
    -8,
    'americas',
    'north_america',
    'modern',
    'highrise',
    'arch',
    'west',
    'Pacific Sunset 89.9 FM',
    'Dream Pop & Jazz Costero',
    'Observatorio & Bulevar del Pacífico',
    ['DTLA', 'Arts District', 'Hollywood', 'Santa Mónica', 'Griffith Sierra'],
    ['Metro Ligero', 'Metrolink', 'Carril Costero'],
    4.8
  ),
  makeCity(
    'miami',
    'Miami',
    'EE. UU.',
    25.7617,
    -80.1918,
    -5,
    'americas',
    'latin_tropical',
    'modern',
    'highrise',
    'bridge_tower',
    'east',
    'Biscayne Breeze 91.3 FM',
    'Latin Jazz & Tropical Synth',
    'Brickell & Bahía Vizcaína',
    ['Brickell', 'Miami Beach', 'Wynwood', 'Coconut Grove', 'Everglades Borde'],
    ['Metromover', 'Brightline Alta Vel.', 'Cruceros'],
    6.4
  ),
  makeCity(
    'san_francisco',
    'San Francisco',
    'EE. UU.',
    37.7749,
    -122.4194,
    -8,
    'americas',
    'north_america',
    'metro',
    'highrise',
    'bridge_tower',
    'west',
    'Golden Fog 88.5 FM',
    'Psychedelic Folk & Ambient',
    'Embarcadero & Puente Golden Gate',
    ['Financial District', 'North Beach', 'Mission', 'Embarcadero', 'Presidio'],
    ['Cable Car', 'BART Regional', 'Ferries Bahía'],
    1.2
  ),

  // ======================== EUROPA ========================
  makeCity(
    'madrid',
    'Madrid',
    'España',
    40.4168,
    -3.7038,
    1,
    'europe',
    'mediterranean',
    'classic',
    'historic',
    'rotunda',
    'none',
    'Onda Ibérica 98.4 FM',
    'Acústica & Jazz Urbano',
    'Gran Vía & Parque del Retiro',
    ['Sol y Gran Vía', 'Parque del Retiro', 'Chamberí Norte', 'Barrio de las Letras', 'Sierra y Embalse'],
    ['Metro Madrid', 'Cercanías', 'AVE Alta Vel.'],
    2.5,
    true
  ),
  makeCity(
    'barcelona',
    'Barcelona',
    'España',
    41.3874,
    2.1686,
    1,
    'europe',
    'mediterranean',
    'classic',
    'midrise',
    'rotunda',
    'south',
    'Mediterrània 99.4 FM',
    'Rumba Catalana & Nu-Jazz',
    'Eixample & Puerto Olímpico',
    ['Eixample', 'Barceloneta', 'Gràcia Norte', 'El Born', 'Montjuïc'],
    ['Tramvia', 'Rodalies', 'Puerto Mediterráneo'],
    3.2
  ),
  makeCity(
    'paris',
    'París',
    'Francia',
    48.8566,
    2.3522,
    1,
    'europe',
    'europe_north',
    'classic',
    'historic',
    'tower',
    'none',
    'Seine Nocturne 106.7 FM',
    'Chanson & Lounge',
    'Bulevares del Sena & Torre Mirador',
    ['Île de la Cité', 'Le Marais', 'Montmartre', 'Saint-Germain', 'Bois de Boulogne'],
    ['Métro', 'RER Regional', 'TGV Express'],
    1.1
  ),
  makeCity(
    'london',
    'Londres',
    'Reino Unido',
    51.5074,
    -0.1278,
    0,
    'europe',
    'europe_north',
    'metro',
    'highrise',
    'bridge_tower',
    'south',
    'Thames Ambient 95.8 FM',
    'Downtempo & Electró-Acústica',
    'City of London & Puente del Támesis',
    ['Westminster', 'Canary Wharf', 'Camden', 'South Bank', 'Hyde Park'],
    ['Underground', 'Elizabeth Line', 'River Bus'],
    0.4
  ),
  makeCity(
    'berlin',
    'Berlín',
    'Alemania',
    52.52,
    13.405,
    1,
    'europe',
    'europe_north',
    'modern',
    'midrise',
    'tower',
    'none',
    'Spree Minimal 100.6 FM',
    'Ambient Techno & Neoclásica',
    'Alexanderplatz & Tiergarten',
    ['Mitte', 'Kreuzberg', 'Prenzlauer Berg', 'Charlottenburg', 'Tiergarten'],
    ['U-Bahn', 'S-Bahn', 'ICE Alta Vel.'],
    0.2
  ),
  makeCity(
    'rome',
    'Roma',
    'Italia',
    41.9028,
    12.4964,
    1,
    'europe',
    'mediterranean',
    'classic',
    'historic',
    'rotunda',
    'none',
    'Tevere Classica 93.3 FM',
    'Barroco & Cine Italiano',
    'Foros & Cúpula del Panteón',
    ['Centro Storico', 'Villa Borghese', 'Prati', 'Trastevere', 'Colinas del Tíber'],
    ['Tram Roma', 'Metro', 'Frecciarossa'],
    3.6
  ),
  makeCity(
    'lisbon',
    'Lisboa',
    'Portugal',
    38.7223,
    -9.1393,
    0,
    'europe',
    'mediterranean',
    'classic',
    'historic',
    'arch',
    'south',
    'Tejo Fado 103.0 FM',
    'Fado Acústico & Lusofonia',
    'Praça do Comércio & Estuario del Tajo',
    ['Baixa Chiado', 'Alfama', 'Avenidas Novas', 'Belém', 'Parque Florestal'],
    ['Elétrico 28', 'Comboio', 'Cacilheiros'],
    3.4
  ),
  makeCity(
    'amsterdam',
    'Ámsterdam',
    'Países Bajos',
    52.3676,
    4.9041,
    1,
    'europe',
    'europe_north',
    'classic',
    'historic',
    'rotunda',
    'east',
    'Amstel Canal 92.8 FM',
    'Chillout & Acústica Holandesa',
    'Cinturón de Canales & Puerto del IJ',
    ['Centrum', 'Oostelijk Haven', 'Noord', 'De Pijp', 'Vondelpark'],
    ['Tranvía GVB', 'Red de Bicis', 'Ferries IJ'],
    0.6
  ),
  makeCity(
    'stockholm',
    'Estocolmo',
    'Suecia',
    59.3293,
    18.0686,
    1,
    'europe',
    'europe_north',
    'modern',
    'midrise',
    'arch',
    'east',
    'Nordic Aurora 94.1 FM',
    'Post-Rock & Folk Nórdico',
    'Gamla Stan & Archipiélago Báltico',
    ['Gamla Stan', 'Djurgården', 'Norrmalm', 'Södermalm', 'Kungsholmen'],
    ['Tunnelbana', 'Pendeltåg', 'Barcos Archipiélago'],
    -2.5
  ),
  makeCity(
    'athens',
    'Atenas',
    'Grecia',
    37.9838,
    23.7275,
    2,
    'europe',
    'mediterranean',
    'classic',
    'historic',
    'rotunda',
    'south',
    'Aegean Lyra 96.4 FM',
    'Rebetiko & Guitarra Egea',
    'Acrópolis & Puerto del Pireo',
    ['Plaka', 'Kolonaki', 'Exarchia', 'El Pireo', 'Monte Licabeto'],
    ['Tranvía Costero', 'Metro', 'Ferries Egeo'],
    4.8
  ),
  makeCity(
    'reykjavik',
    'Reikiavik',
    'Islandia',
    64.1466,
    -21.9426,
    0,
    'europe',
    'europe_north',
    'modern',
    'historic',
    'arch',
    'west',
    'Geothermal Wave 90.1 FM',
    'Ambient Ártico & Cuerdas',
    'Bahía Faxaflói & Arquitectura Geotérmica',
    ['Miðborg', 'Laugardalur', 'Hlíðar', 'Vesturbær', 'Reserva Geotérmica'],
    ['Bus Eléctrico', 'Bicicleta', 'Puerto Norte'],
    -4.2
  ),

  // ======================== ASIA Y ORIENTE MEDIO ========================
  makeCity(
    'tokyo',
    'Tokio',
    'Japón',
    35.6762,
    139.6503,
    9,
    'asia_mideast',
    'east_asia',
    'modern',
    'highrise',
    'tower',
    'east',
    'Shibuya Wave 81.3 FM',
    'City Pop & Synth Nocturno',
    'Bahía de Tokio & Viaducto Shinkansen',
    ['Shibuya Central', 'Odaiba y Bahía', 'Marunouchi Norte', 'Shimokitazawa', 'Parque Yoyogi'],
    ['Metro', 'Yamanote', 'Shinkansen'],
    1.5,
    true
  ),
  makeCity(
    'seoul',
    'Seúl',
    'Corea del Sur',
    37.5665,
    126.978,
    9,
    'asia_mideast',
    'east_asia',
    'modern',
    'highrise',
    'tower',
    'none',
    'Han River Beat 93.1 FM',
    'K-Indie & Lo-Fi Electrónico',
    'Torre Namsan & Corredor del Río Han',
    ['Myeongdong', 'Gangnam Este', 'Jongno Norte', 'Hongdae', 'Monte Namsan'],
    ['Metro Seúl', 'KTX Alta Vel.', 'Bicis Ttareungi'],
    1.2
  ),
  makeCity(
    'singapore',
    'Singapur',
    'Singapur',
    1.3521,
    103.8198,
    8,
    'asia_mideast',
    'southeast_asia',
    'modern',
    'highrise',
    'arch',
    'south',
    'Marina Canopy 92.4 FM',
    'Botanical Ambient & Jazz',
    'Marina Bay & Jardines Verticales',
    ['Civic District', 'Gardens East', 'Orchard', 'Marina Bay', 'Reserva MacRitchie'],
    ['MRT Automático', 'LRT', 'Ferries Estrecho'],
    7.2
  ),
  makeCity(
    'bangkok',
    'Bangkok',
    'Tailandia',
    13.7563,
    100.5018,
    7,
    'asia_mideast',
    'southeast_asia',
    'tropical',
    'highrise',
    'tower',
    'south',
    'Chao Phraya 98.0 FM',
    'Molam Moderno & Chill',
    'Skytrain Siam & Río Chao Phraya',
    ['Siam', 'Sukhumvit', 'Ari Norte', 'Rattanakosin', 'Lumphini'],
    ['BTS Skytrain', 'MRT', 'Barcos Fluviales'],
    7.6
  ),
  makeCity(
    'dubai',
    'Dubái',
    'Emiratos Árabes Unidos',
    25.2048,
    55.2708,
    4,
    'asia_mideast',
    'middle_east_arid',
    'modern',
    'highrise',
    'tower',
    'west',
    'Arabian Horizon 104.4 FM',
    'Oud Contemporáneo & Lounge',
    'Downtown Skyline & Golfo Pérsico',
    ['Downtown Core', 'DIFC', 'Deira Creek', 'Jumeirah Costa', 'Reserva Al Marmoom'],
    ['Metro Elevado', 'Tranvía', 'Abra Marítima'],
    8.8
  ),
  makeCity(
    'istanbul',
    'Estambul',
    'Turquía',
    41.0082,
    28.9784,
    3,
    'asia_mideast',
    'mediterranean',
    'classic',
    'midrise',
    'rotunda',
    'east',
    'Bósforo 94.8 FM',
    'Anatolian Folk & Jazz',
    'Estrecho del Bósforo & Sultanahmet',
    ['Sultanahmet', 'Kadıköy', 'Beyoğlu', 'Beşiktaş', 'Bosque de Belgrado'],
    ['Tranvía T1', 'Marmaray', 'Ferries Bósforo'],
    2.6
  ),
  makeCity(
    'mumbai',
    'Bombay (Mumbai)',
    'India',
    19.076,
    72.8777,
    5.5,
    'asia_mideast',
    'southeast_asia',
    'metro',
    'highrise',
    'arch',
    'west',
    'Marine Drive 91.9 FM',
    'Sitar Fusion & Indie',
    'Marine Drive & Bahía de Back Bay',
    ['Fort & Colaba', 'Bandra', 'Lower Parel', 'Marine Drive', 'Parque Sanjay Gandhi'],
    ['Metro Mumbai', 'Suburbano', 'Ferries Puerto'],
    6.8
  ),
  makeCity(
    'beijing',
    'Pekín',
    'China',
    39.9042,
    116.4074,
    8,
    'asia_mideast',
    'east_asia',
    'metro',
    'highrise',
    'arch',
    'none',
    'Jingcheng 97.4 FM',
    'Guzheng & Electrónica Urbana',
    'Eje Central & Distrito CBD',
    ['Dongcheng', 'Chaoyang CBD', 'Haidian', 'Xicheng', 'Colinas Fragantes'],
    ['Metro Pekín', 'Tren Alta Vel.', 'Red Bici'],
    1.0
  ),

  // ======================== ÁFRICA ========================
  makeCity(
    'cairo',
    'El Cairo',
    'Egipto',
    30.0444,
    31.2357,
    2,
    'africa',
    'middle_east_arid',
    'classic',
    'midrise',
    'rotunda',
    'none',
    'Nile Horizon 105.3 FM',
    'Música del Nilo & Oud',
    'Zamalek & Ribera del Nilo',
    ['Zamalek', 'Cairo Histórico', 'Heliópolis', 'Maadi', 'Meseta Occidental'],
    ['Metro El Cairo', 'Monorraíl', 'Falúas Nilo'],
    7.4
  ),
  makeCity(
    'cape_town',
    'Ciudad del Cabo',
    'Sudáfrica',
    -33.9249,
    18.4241,
    2,
    'africa',
    'africa_savanna',
    'tropical',
    'midrise',
    'arch',
    'west',
    'Table Bay 94.5 FM',
    'Cape Jazz & Acústica',
    'V&A Waterfront & Montaña de la Mesa',
    ['City Bowl', 'Woodstock', 'Waterfront', 'Sea Point', 'Table Mountain'],
    ['MyCiTi BRT', 'Metrorail', 'Ferries Robben'],
    3.5
  ),
  makeCity(
    'nairobi',
    'Nairobi',
    'Kenia',
    -1.2921,
    36.8219,
    3,
    'africa',
    'africa_savanna',
    'tropical',
    'midrise',
    'tower',
    'none',
    'Savanna Horizon 96.3 FM',
    'Afro-Folk & Marimba',
    'Skyline Central & Parque Nacional',
    ['CBD Nairobi', 'Kilimani', 'Westlands', 'Karen', 'Reserva Sabana'],
    ['Expreso SGR', 'Autobús Urbano', 'Bici Verde'],
    4.6
  ),
  makeCity(
    'lagos',
    'Lagos',
    'Nigeria',
    6.5244,
    3.3792,
    1,
    'africa',
    'africa_savanna',
    'metro',
    'highrise',
    'bridge_tower',
    'south',
    'Eko Atlantic 99.9 FM',
    'Afrobeats Acústico & Highlife',
    'Victoria Island & Puente de la Laguna',
    ['Victoria Island', 'Ikoyi', 'Yaba', 'Lagos Marina', 'Lekki Reserva'],
    ['Lagos Rail Blue', 'BRT', 'Ferries Laguna'],
    6.9
  ),

  // ======================== OCEANÍA ========================
  makeCity(
    'sydney',
    'Sídney',
    'Australia',
    -33.8688,
    151.2093,
    10,
    'oceania',
    'oceania_coastal',
    'modern',
    'highrise',
    'bridge_tower',
    'east',
    'Harbour Breeze 92.9 FM',
    'Surf Indie & Jazz del Puerto',
    'Circular Quay & Puente de la Bahía',
    ['Circular Quay', 'Bondi Costa', 'North Sydney', 'Surry Hills', 'Blue Mountains'],
    ['Light Rail', 'Sydney Trains', 'Sydney Ferries'],
    3.8
  ),
  makeCity(
    'auckland',
    'Auckland',
    'Nueva Zelanda',
    -36.8485,
    174.7633,
    12,
    'oceania',
    'oceania_coastal',
    'modern',
    'midrise',
    'tower',
    'east',
    'Waitematā Sound 95.0 FM',
    'Indie Austral & Polinesia',
    'Sky Tower & Puerto de Waitematā',
    ['Auckland CBD', 'Viaduct Harbour', 'Parnell', 'Ponsonby', 'Waitākere'],
    ['AT Rail', 'Bus Eléctrico', 'Ferries Golfo'],
    2.4
  ),
];

export const CITIES: Record<CityId, CityDefinition> = Object.fromEntries(
  GLOBAL_CITY_CATALOG.map((c) => [c.id, c])
);

export const CITY_LIST: CityDefinition[] = GLOBAL_CITY_CATALOG;

const DYNAMIC_GEO_CITIES: Record<string, CityDefinition> = {};

function inferRegionFromCoords(lat: number, lon: number): {
  continent: ContinentId;
  regionBiome: RegionBiomeId;
  facadeStyle: FacadeStyle;
  skylineTier: SkylineTier;
  landmarkArchetype: LandmarkArchetype;
  coastSide: CityDefinition['coastSide'];
} {
  const absLat = Math.abs(lat);
  let continent: ContinentId = 'europe';
  let regionBiome: RegionBiomeId = 'mediterranean';

  if (lon < -30) {
    continent = 'americas';
    if (lat > 24) regionBiome = 'north_america';
    else if (lat > -18 && lon > -85) regionBiome = 'latin_tropical';
    else regionBiome = 'latin_andean';
  } else if (lon >= 110 && lat < -8) {
    continent = 'oceania';
    regionBiome = 'oceania_coastal';
  } else if (lon >= -20 && lon <= 55 && lat < 34) {
    continent = 'africa';
    regionBiome = lat > 18 ? 'middle_east_arid' : 'africa_savanna';
  } else if (lon > 35 || (lon > 26 && lat < 42)) {
    continent = 'asia_mideast';
    if (lon < 65) regionBiome = 'middle_east_arid';
    else if (lat < 22) regionBiome = 'southeast_asia';
    else regionBiome = 'east_asia';
  } else {
    continent = 'europe';
    regionBiome = lat > 46 ? 'europe_north' : 'mediterranean';
  }

  const facadeStyle: FacadeStyle =
    regionBiome === 'east_asia' || regionBiome === 'oceania_coastal'
      ? 'modern'
      : regionBiome === 'north_america'
        ? 'metro'
        : regionBiome === 'latin_tropical' || regionBiome === 'africa_savanna' || regionBiome === 'southeast_asia'
          ? 'tropical'
          : 'classic';

  const skylineTier: SkylineTier =
    facadeStyle === 'modern' || facadeStyle === 'metro' ? 'highrise' : absLat < 28 ? 'midrise' : 'historic';

  const landmarkArchetype: LandmarkArchetype =
    facadeStyle === 'modern' ? 'tower' : facadeStyle === 'metro' ? 'arch' : 'rotunda';

  const coastSelector = Math.abs(Math.round(lat * 10 + lon * 10)) % 4;
  const coastSide: CityDefinition['coastSide'] =
    coastSelector === 0 ? 'south' : coastSelector === 1 ? 'east' : coastSelector === 2 ? 'west' : 'none';

  return { continent, regionBiome, facadeStyle, skylineTier, landmarkArchetype, coastSide };
}

export function getCityDefinition(cityId: CityId): CityDefinition {
  return CITIES[cityId] ?? DYNAMIC_GEO_CITIES[cityId] ?? GLOBAL_CITY_CATALOG[0];
}

export function registerDynamicCity(def: CityDefinition): void {
  DYNAMIC_GEO_CITIES[def.id] = def;
}

export function haversineDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const r = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return r * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function findNearestCatalogCity(lat: number, lon: number): { city: CityDefinition; distanceKm: number } {
  let best = GLOBAL_CITY_CATALOG[0];
  let bestDist = Infinity;
  for (let i = 0; i < GLOBAL_CITY_CATALOG.length; i++) {
    const c = GLOBAL_CITY_CATALOG[i];
    const d = haversineDistanceKm(lat, lon, c.lat, c.lon);
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }
  return { city: best, distanceKm: bestDist };
}

export function resolveOrCreateGeoCity(lat: number, lon: number, customLabel?: string): CityDefinition {
  const clampedLat = Math.max(-85, Math.min(85, lat));
  const clampedLon = Math.max(-180, Math.min(180, lon));

  if (!customLabel) {
    const nearest = findNearestCatalogCity(clampedLat, clampedLon);
    if (nearest.distanceKm < 80) {
      return nearest.city;
    }
  }

  const key = `geo_${clampedLat.toFixed(2)}_${clampedLon.toFixed(2)}`;
  if (DYNAMIC_GEO_CITIES[key]) {
    if (customLabel) DYNAMIC_GEO_CITIES[key].name = customLabel;
    return DYNAMIC_GEO_CITIES[key];
  }

  const { continent, regionBiome, facadeStyle, skylineTier, landmarkArchetype, coastSide } = inferRegionFromCoords(
    clampedLat,
    clampedLon
  );
  const utcOffset = Math.round(clampedLon / 15);
  const latStr = `${Math.abs(clampedLat).toFixed(2)}°${clampedLat >= 0 ? 'N' : 'S'}`;
  const lonStr = `${Math.abs(clampedLon).toFixed(2)}°${clampedLon >= 0 ? 'E' : 'O'}`;
  const displayName = customLabel || `Sector ${latStr} ${lonStr}`;
  const climateBiasK = Number((8.0 - (Math.abs(clampedLat) / 90) * 14).toFixed(1));

  const created: CityDefinition = {
    id: key,
    name: displayName,
    country: `Coordenadas ${latStr}, ${lonStr}`,
    lat: clampedLat,
    lon: clampedLon,
    utcOffset,
    continent,
    regionBiome,
    facadeStyle,
    skylineTier,
    landmarkArchetype,
    hasCoastline: coastSide !== 'none',
    coastSide,
    radioStation: `Atlas Mundial ${(88 + (Math.abs(Math.round(clampedLat + clampedLon)) % 19)).toFixed(1)} FM`,
    radioGenre: 'Ambiente Regional & Acústica',
    palette: { ...BIOME_PALETTES[regionBiome] },
    landmarkName: `Plaza Regional (${latStr} · ${lonStr})`,
    districtNames: ['Núcleo Central', 'Paseo Este', 'Corredor Norte', 'Bulevar Sur', 'Reserva Natural'],
    transitModes: ['Tranvía', 'Tren Regional', 'Corredor Verde'],
    climateBiasK,
    isDynamicGeo: true,
  };

  DYNAMIC_GEO_CITIES[key] = created;
  return created;
}

export function normalizeCitySearchText(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function matchCatalogCityByName(rawQuery: string): CityDefinition | null {
  const norm = normalizeCitySearchText(rawQuery.trim());
  if (!norm) return null;

  // Exact match first, then substring match across name/country/id
  for (const c of GLOBAL_CITY_CATALOG) {
    if (normalizeCitySearchText(c.name) === norm || c.id.replace(/_/g, ' ') === norm) {
      return c;
    }
  }
  for (const c of GLOBAL_CITY_CATALOG) {
    const cn = normalizeCitySearchText(c.name);
    const cc = normalizeCitySearchText(c.country);
    if (cn.includes(norm) || norm.includes(cn) || cc === norm || c.id.replace(/_/g, ' ').includes(norm)) {
      return c;
    }
  }
  return null;
}
