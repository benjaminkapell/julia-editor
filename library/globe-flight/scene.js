// Halftone Earth: the camera swoops down toward the route, an accent arc flies from city to city with a
// glowing head, and both ends pop a pin with a name card. Continents are rough coastlines bent by layered
// sine noise and drawn as dots; the framing adapts so a hop across Europe and a flight to Sydney both read.
import * as THREE from 'three';
import { el, stage, rand } from '/engine/src/util.js';
import { cutaway, textWidth, ease, seg, lerp, clamp, spring } from '/engine/src/kit.js';

// [lat, lon]: cities, plus countries at roughly their middle
const PLACES = {
  london: [51.51, -0.13], paris: [48.86, 2.35], berlin: [52.52, 13.4], madrid: [40.42, -3.7], barcelona: [41.39, 2.17],
  lisbon: [38.72, -9.14], porto: [41.15, -8.61], rome: [41.9, 12.5], milan: [45.46, 9.19], amsterdam: [52.37, 4.9],
  brussels: [50.85, 4.35], vienna: [48.21, 16.37], zurich: [47.38, 8.54], munich: [48.14, 11.58], hamburg: [53.55, 9.99],
  frankfurt: [50.11, 8.68], copenhagen: [55.68, 12.57], stockholm: [59.33, 18.07], oslo: [59.91, 10.75], helsinki: [60.17, 24.94],
  dublin: [53.35, -6.26], edinburgh: [55.95, -3.19], manchester: [53.48, -2.24], prague: [50.08, 14.44], warsaw: [52.23, 21.01],
  budapest: [47.5, 19.04], athens: [37.98, 23.73], istanbul: [41.01, 28.98], kyiv: [50.45, 30.52], moscow: [55.76, 37.62],
  reykjavik: [64.15, -21.94], 'tel aviv': [32.09, 34.78], dubai: [25.2, 55.27], 'abu dhabi': [24.45, 54.38], doha: [25.29, 51.53],
  riyadh: [24.71, 46.68], cairo: [30.04, 31.24], marrakech: [31.63, -7.99], casablanca: [33.57, -7.59], lagos: [6.52, 3.38],
  accra: [5.6, -0.19], nairobi: [-1.29, 36.82], 'addis ababa': [9.03, 38.74], 'cape town': [-33.92, 18.42], johannesburg: [-26.2, 28.05],
  mumbai: [19.08, 72.88], delhi: [28.61, 77.21], bangalore: [12.97, 77.59], bangkok: [13.76, 100.5], singapore: [1.35, 103.82],
  'kuala lumpur': [3.14, 101.69], jakarta: [-6.21, 106.85], bali: [-8.34, 115.09], manila: [14.6, 120.98], 'hong kong': [22.32, 114.17],
  shanghai: [31.23, 121.47], beijing: [39.9, 116.4], taipei: [25.03, 121.57], seoul: [37.57, 126.98], tokyo: [35.68, 139.69],
  osaka: [34.69, 135.5], sydney: [-33.87, 151.21], melbourne: [-37.81, 144.96], brisbane: [-27.47, 153.03], perth: [-31.95, 115.86],
  auckland: [-36.85, 174.76], honolulu: [21.31, -157.86], 'los angeles': [34.05, -118.24], 'san francisco': [37.77, -122.42],
  seattle: [47.61, -122.33], vancouver: [49.28, -123.12], 'las vegas': [36.17, -115.14], denver: [39.74, -104.99], austin: [30.27, -97.74],
  chicago: [41.88, -87.63], toronto: [43.65, -79.38], montreal: [45.5, -73.57], boston: [42.36, -71.06], 'new york': [40.71, -74.01],
  washington: [38.91, -77.04], miami: [25.76, -80.19], havana: [23.11, -82.37], 'mexico city': [19.43, -99.13], bogota: [4.71, -74.07],
  lima: [-12.05, -77.04], santiago: [-33.45, -70.67], 'buenos aires': [-34.6, -58.38], 'sao paulo': [-23.55, -46.63], 'rio de janeiro': [-22.91, -43.17],
  // countries
  'united kingdom': [53, -1.8], england: [52.6, -1.5], scotland: [56.8, -4.2], ireland: [53.2, -8], france: [46.6, 2.4], germany: [51.2, 10.4],
  spain: [40.2, -3.6], portugal: [39.6, -8], italy: [42.8, 12.6], netherlands: [52.2, 5.5], belgium: [50.6, 4.6], switzerland: [46.8, 8.2],
  austria: [47.6, 14.1], poland: [52, 19.4], czechia: [49.8, 15.5], hungary: [47.2, 19.5], greece: [39.1, 22], sweden: [62, 15],
  norway: [61.5, 9], denmark: [56, 9.5], finland: [62, 25.7], iceland: [64.9, -18.6], ukraine: [49, 31.4], russia: [56, 45], turkey: [39, 35.2],
  israel: [31, 34.9], uae: [24, 54], 'saudi arabia': [24, 45], egypt: [26.8, 30.8], morocco: [31.8, -7.1], nigeria: [9.1, 8.7], kenya: [0.2, 37.9],
  'south africa': [-29, 25], india: [22, 79], china: [35, 104], japan: [36.2, 138.3], 'south korea': [36.5, 127.9], thailand: [15.8, 101],
  vietnam: [16, 106.5], indonesia: [-2.5, 118], philippines: [12.9, 121.8], australia: [-25.3, 133.8], 'new zealand': [-41.5, 172.8],
  canada: [56.1, -106.3], 'united states': [39.8, -98.6], mexico: [23.6, -102.5], brazil: [-10.8, -52.9], argentina: [-35.4, -65.2],
  colombia: [4.6, -74.3], peru: [-9.2, -75], chile: [-35.7, -71.5],
};
const ALIAS = {
  nyc: 'new york', 'new york city': 'new york', la: 'los angeles', sf: 'san francisco', rio: 'rio de janeiro', hk: 'hong kong',
  'new delhi': 'delhi', bombay: 'mumbai', bengaluru: 'bangalore', kiev: 'kyiv', lisboa: 'lisbon', munchen: 'munich', roma: 'rome',
  wien: 'vienna', praha: 'prague', koln: 'berlin', uk: 'united kingdom', britain: 'united kingdom', 'great britain': 'united kingdom',
  us: 'united states', usa: 'united states', america: 'united states', holland: 'netherlands', 'czech republic': 'czechia',
  korea: 'south korea', 'washington dc': 'washington', dc: 'washington', 'ho chi minh city': 'vietnam', saigon: 'vietnam',
};

// rough coastlines, [lon, lat, lon, lat, ...]; inland seas are cut back out
const LAND = [
  // North America
  [-168, 66, -163, 69.5, -156, 71.3, -148, 70.3, -140, 69.6, -133, 69.5, -126, 70, -117, 68.8, -108, 68.3, -97, 68, -94, 71.8, -89, 68.5, -82, 69.5,
    -81.5, 66.5, -86.5, 64, -92.5, 62, -94.5, 59, -92.5, 57, -87, 55.5, -82.5, 55, -79.5, 51.5, -78.7, 56, -77, 60, -78, 62.3, -73, 62, -69.5, 61,
    -69, 58.8, -64.5, 60.3, -61.5, 56.5, -57.5, 54, -55.8, 51.8, -59, 48, -60, 46, -64, 46, -66, 44.5, -67, 44.6, -70.3, 43.5, -70.6, 41.8, -74, 40.5,
    -75, 38.5, -76.3, 37, -75.5, 35.2, -77.5, 34.4, -79.2, 33.2, -81, 31.5, -80.2, 27.5, -80.2, 25.3, -81.5, 25.4, -82.6, 27.8, -82.8, 29.6, -84.5, 29.8,
    -86.3, 30.4, -89.6, 30.2, -90.5, 29.1, -94, 29.6, -97.2, 27.8, -97.5, 24.5, -97.8, 22, -96.2, 19.3, -94.5, 18.2, -91.5, 18.5, -90.4, 21, -87.2, 21.4,
    -87.5, 18.5, -88.3, 16.2, -86, 15.9, -83.3, 15.1, -83.6, 11.6, -82.2, 9.2, -79.6, 9.6, -77.4, 8.6, -77.9, 7.2, -80, 7.3, -81.5, 8, -83.6, 8.5,
    -85.7, 11.1, -87.6, 13.1, -91.4, 13.9, -94.5, 16.1, -96.5, 15.7, -99.5, 16.7, -103.5, 18.3, -105.6, 20.5, -105.4, 22.5, -109, 26, -112, 29.5,
    -114.8, 31.8, -113, 29, -111, 25.5, -109.9, 23, -112, 24.8, -114.2, 28, -115.7, 30.3, -117.1, 32.5, -118.5, 34, -120.6, 34.6, -121.9, 36.6,
    -122.5, 37.8, -123.8, 39.8, -124.3, 42, -124, 46.2, -124.7, 48.4, -123.3, 49, -124.5, 50, -127.5, 51, -130, 54.5, -133.8, 57.5, -136.5, 58.3,
    -139.8, 59.7, -143.5, 60, -146.6, 60.8, -149.5, 59.8, -151.8, 59.2, -153.5, 58.5, -156.5, 57, -158.6, 56.2, -161.8, 55.3, -164.7, 54.6, -158, 58.5,
    -161.8, 59, -162.5, 60.3, -165.2, 61.7, -164.5, 63, -161, 64.5, -163.8, 64.6, -166.5, 65.3, -164.5, 66.5],
  [-80, 73.6, -72, 71.5, -67, 69.5, -61.8, 66.8, -64.5, 63.5, -68.5, 62.5, -73.5, 64.3, -77.8, 64.6, -74, 67.7, -80, 69.8, -85, 71, -89, 73.2], // Baffin
  [-118.5, 69, -112, 68.5, -101.5, 68.5, -100.5, 70.5, -105, 73, -114, 73, -119, 71.5], // Victoria Is.
  [-125.5, 71.9, -120.5, 74.3, -115, 73.5, -117.5, 71.5, -123, 71], // Banks Is.
  [-120, 76, -110, 78.6, -98, 80.5, -86, 82.5, -64, 83, -61, 82, -70, 79.6, -77.5, 77.5, -80, 74.6, -92, 74.4, -98, 75.5, -106, 75.6, -116, 75],
  [-59.3, 47.6, -57, 51.5, -55.4, 51.6, -53.5, 49.6, -52.6, 47.6, -53.6, 46.6, -55.8, 47], // Newfoundland
  [-73, 78.3, -66, 80.2, -60, 81.9, -45, 82.7, -30, 83.6, -20, 82.5, -17, 80, -19, 77, -18.5, 75, -21.5, 72.5, -22, 70.5, -25, 69, -32, 68,
    -36, 65.8, -40.5, 64.5, -43, 60.2, -46, 60.8, -49.5, 62.5, -51, 64.5, -53, 66.5, -54, 69, -51.5, 70.5, -55, 72, -57, 74.5, -61, 76, -67, 76.5, -72, 77.5],
  [-85, 21.8, -82, 23.1, -77.5, 22.2, -74.2, 20.2, -77.7, 19.9, -80.5, 22, -83, 21.9], // Cuba
  [-74.5, 18.4, -72.8, 19.9, -70, 19.7, -68.4, 18.6, -71.2, 17.7], // Hispaniola
  // South America
  [-77.5, 8.5, -75.5, 10.8, -71.5, 12.3, -68, 10.5, -62, 10.6, -60, 8.5, -57, 6, -52, 5, -50, 1.5, -48, -1, -44, -2.5, -38.5, -3.8, -35, -5.5,
    -35, -9, -37, -12.5, -39, -17.5, -40, -21.5, -42, -23, -46, -24, -48.5, -27.5, -50.5, -31, -53, -34, -56, -34.8, -57.5, -36.5, -57.5, -38.5,
    -62, -39, -65, -41, -64.5, -42.5, -67, -46, -66, -48, -69, -51, -68.5, -53, -71, -54, -74, -52.5, -75.5, -48, -74, -44, -73.5, -40, -73.5, -37,
    -71.5, -31, -71.5, -25, -70.3, -18.5, -75, -15.5, -76.5, -13, -79.5, -7.5, -81.2, -5, -80, -1, -80, 1.5, -78.8, 1.8, -77.3, 4, -77.5, 7],
  // Eurasia: Iberia, the north Mediterranean shore, Arabia, India, Indochina, China, Siberia, the Arctic, Scandinavia, the Baltic, France
  [-9.3, 43.1, -8.9, 41.5, -9.5, 38.8, -8.8, 37.1, -7.4, 37.2, -6.3, 36.6, -5.6, 36, -4.4, 36.7, -2.1, 36.7, -0.6, 37.6, 0.2, 38.8, -0.3, 39.5,
    0.9, 40.9, 3.2, 41.9, 3.1, 43.3, 4.8, 43.4, 6.6, 43.2, 7.5, 43.8, 8.8, 44.4, 10.2, 43.9, 10.6, 42.9, 11.8, 42.1, 13, 41.2, 14.5, 40.7, 15.7, 40,
    16.1, 38.9, 15.7, 38, 16.6, 38.4, 17.1, 39.4, 16.6, 40.1, 18.5, 40.2, 17, 41, 15.9, 41.6, 14.2, 42.4, 13.6, 43.6, 12.3, 44.6, 12.4, 45.4, 13.6, 45.7,
    14.4, 45.2, 15.3, 44.3, 16.5, 43.5, 18.4, 42.5, 19.4, 41.8, 19.4, 40.4, 20.1, 39.6, 21.1, 38.3, 21.7, 36.8, 22.5, 36.4, 23.1, 37.4, 23.2, 38.2,
    22.6, 40.4, 23.7, 40.2, 24.4, 40.9, 26, 40.8, 26.2, 39.5, 26.9, 38.4, 27.3, 37, 28.3, 36.7, 29.6, 36.2, 30.6, 36.8, 32.5, 36.1, 34, 36.3, 35.5, 36.6,
    35.8, 35.4, 35.5, 33.9, 35.1, 33, 34.2, 31.3, 34.9, 29.5, 36.5, 26, 37.5, 24.2, 38.8, 22.2, 39.6, 20.5, 40.8, 18.6, 42, 16.5, 42.8, 14.8, 43.3, 12.7,
    44.6, 12.7, 45.6, 13.3, 48, 14, 49.6, 14.8, 52.2, 15.6, 53.5, 16.6, 55.3, 17.4, 56.8, 18.6, 57.8, 19, 58.6, 20.5, 59.8, 22.4, 58.8, 23.6, 57.3, 23.9,
    56.4, 24.9, 56.3, 26.2, 55.5, 25.6, 54.6, 24.4, 53.4, 24.1, 51.6, 24.3, 51.5, 26, 50.1, 26.6, 49.1, 27.6, 48.4, 28.5, 48, 29.9, 49, 30.3, 50.3, 30,
    51, 28.6, 52.6, 27.4, 54.5, 26.6, 56.3, 27.2, 57.2, 25.8, 59, 25.4, 61.6, 25.2, 64, 25.3, 66.6, 25.4, 67.4, 24.2, 68.5, 23.4, 69, 22.4, 70, 21,
    71.3, 20.8, 72.6, 21.4, 72.8, 19.2, 73.4, 16.8, 74.1, 14.8, 74.7, 13, 75.6, 11.6, 76.3, 9.8, 77.5, 8.1, 78.2, 8.9, 79.3, 10.3, 79.9, 11.4,
    80.3, 13.4, 80.2, 15.2, 81.2, 16.3, 82.3, 16.6, 84, 18.2, 85.4, 19.5, 86.9, 20.8, 87, 21.6, 88.3, 21.8, 89.2, 21.8, 91.5, 22.6, 92, 21.3, 92.3, 20.7,
    93.6, 19.6, 94.3, 18.3, 94.4, 16.3, 95.4, 15.8, 97, 16.5, 97.6, 15.3, 98.2, 13.5, 98.5, 10, 98.3, 8.4, 99.6, 6.4, 100.4, 4.3, 101.3, 2.9, 102.4, 2,
    103.4, 1.3, 104.2, 1.4, 103.4, 3.8, 103.4, 5.1, 102.4, 6.1, 101.4, 6.8, 100.4, 7.4, 99.9, 9.2, 99.2, 10.3, 99.9, 12.6, 100.1, 13.4, 100.9, 13.4,
    100.9, 12.6, 101.8, 12.6, 102.9, 11.6, 103.6, 10.5, 104.5, 10.4, 105.1, 8.6, 106.7, 10.3, 109, 11.4, 109.3, 13, 108.8, 15.4, 106.5, 17.8,
    105.7, 18.9, 106.4, 20.2, 107.4, 21, 108.3, 21.6, 110.5, 21.2, 111.8, 21.6, 114.2, 22.3, 115.8, 22.8, 117.2, 23.6, 118.6, 24.6, 119.5, 26.7,
    120.6, 27.8, 121.6, 29, 121.9, 30.9, 120.9, 32.7, 120.3, 34.3, 119.3, 35, 120.8, 36.4, 122.5, 37, 120.5, 37.7, 119, 37.2, 117.7, 38.6, 118.9, 39.2,
    119.8, 40, 121, 40.8, 122.2, 40.5, 121.7, 38.9, 124, 39.8, 125.3, 38, 126.4, 36.5, 126.3, 34.6, 129, 35, 129.5, 36, 129.4, 37, 128.6, 38.3,
    127.5, 39.6, 129.7, 40.9, 130.7, 42.3, 133, 42.8, 135, 43.6, 136.9, 45, 138.4, 46.8, 140.4, 50, 141.3, 53, 137.7, 54.1, 136.7, 54.6, 139, 57.7,
    141.4, 59, 145.5, 59.4, 148.7, 59.4, 151.2, 58.8, 154.4, 59.5, 156.7, 61.5, 160, 61.8, 158, 58, 155.8, 55, 156.4, 52, 156.6, 51, 158.6, 52.9,
    160, 54.2, 162.1, 56.1, 163.2, 57.8, 165, 60.2, 170.3, 60, 174.4, 61.9, 177.4, 62.6, 180, 63, 180, 68.9, 175, 69.8, 170, 70.1, 161.5, 69.6,
    155, 71, 150, 71.6, 140, 72.8, 132.5, 71.8, 127, 73.5, 119, 73.1, 113.5, 73.6, 110, 76.6, 104.3, 77.7, 99.5, 76.3, 92, 75.6, 86.6, 74, 80.6, 72.6,
    74.6, 72.9, 69.2, 73, 68.5, 70.9, 66.8, 69.6, 60.6, 69.8, 55, 68.5, 48.4, 67.7, 44.2, 68.5, 44.2, 66.4, 41, 66.4, 37.5, 64, 34.7, 65.6, 36, 66.8,
    41.2, 66.8, 36.5, 68.9, 30, 69.8, 28.4, 70.9, 25.6, 71.2, 22, 70.6, 19, 70.1, 16, 68.9, 14.3, 67.8, 12.8, 66.2, 11, 64.8, 8.5, 63.4, 5.5, 62.3,
    5, 61.2, 4.9, 60, 5.5, 58.9, 6.6, 58.1, 8.2, 58.1, 10, 59, 10.6, 59.9, 11.2, 59.1, 11.8, 58.3, 12.4, 57, 12.8, 56.2, 12.9, 55.5, 14.3, 55.6,
    16, 56.2, 16.6, 57.4, 16.8, 58.6, 18.5, 59.5, 17.3, 60.6, 17.5, 62, 18.8, 63.5, 20.8, 64.3, 21.6, 65, 22.8, 65.8, 24.8, 65.7, 25.5, 65, 24.9, 64.3,
    22.4, 63.3, 21.3, 62.6, 21.5, 61, 22, 60.2, 23.8, 59.9, 26.5, 60.4, 28.6, 60.6, 30.1, 60, 28.2, 59.6, 26, 59.5, 23.5, 59.2, 23.5, 58.3, 24.3, 57.3,
    23.2, 57, 21.6, 57.5, 21, 56.4, 21.2, 55.2, 19.9, 54.6, 18.6, 54.5, 17, 54.7, 14.6, 53.9, 13, 54.4, 11.2, 54.1, 10, 54.8, 10.2, 56.2, 10.6, 57.7,
    9.6, 57.2, 8.4, 56.9, 8.1, 56.3, 8.2, 55.5, 8.6, 54.9, 8.6, 54, 7.2, 53.5, 6, 53.4, 4.8, 52.9, 4.3, 52.1, 3.4, 51.4, 2.5, 51.1, 1.6, 50.9, 1.5, 50.2,
    0.3, 49.7, -1.1, 49.4, -1.3, 49.7, -1.9, 49.7, -1.6, 48.7, -3, 48.8, -4.7, 48.5, -4.4, 47.9, -2.5, 47.3, -1.2, 46, -1.2, 44.7, -1.5, 43.5, -1.8, 43.4,
    -3.8, 43.5, -5.8, 43.6, -7.9, 43.7],
  [-180, 65, -175, 64.5, -172.5, 64.4, -170.5, 65.6, -169.8, 66.1, -172, 66.9, -175.5, 67.7, -180, 68.9], // Chukotka
  [11, 78.5, 13, 79.8, 18, 80.2, 27, 80, 22, 78.2, 17, 76.6, 14, 77.3], // Svalbard
  [51.5, 71.5, 55, 73, 57, 75.5, 62, 76.5, 68.5, 77, 66, 75.5, 58.5, 73.5, 56, 71.5, 53, 70.8], // Novaya Zemlya
  [-5.7, 50, -3.5, 50.3, -1, 50.7, 1.4, 51.2, 1.6, 52.6, 0.3, 53.4, -0.3, 54.5, -1.6, 55.6, -2.2, 56.8, -1.8, 57.6, -3.3, 58.6, -5, 58.6, -6.2, 57.5,
    -5.6, 56.3, -6, 55.3, -4.8, 54.8, -3.3, 54.9, -3, 53.4, -4.6, 53.3, -4.2, 52.3, -5.1, 51.8, -3.3, 51.4, -4.2, 51.2], // Great Britain
  [-6, 52.2, -6.2, 53.9, -5.6, 54.6, -7.3, 55.4, -8.5, 54.9, -10, 54, -9.9, 51.7, -8.3, 51.6], // Ireland
  [-24, 65.5, -22, 66.4, -18, 66.2, -14.5, 66.2, -13.6, 65, -15, 64.2, -18.5, 63.4, -22.7, 63.8], // Iceland
  [11, 55.4, 11.2, 55.9, 12.3, 56.1, 12.6, 55.7, 12.2, 55, 11.4, 55.1], // Zealand
  [12.4, 38.1, 15.6, 38.3, 15.1, 36.7, 12.5, 37.6], [8.4, 41, 9.8, 41, 9.6, 39, 8.4, 39], [8.6, 42.9, 9.5, 43, 9.5, 41.4, 8.8, 41.6],
  [23.5, 35.6, 24, 35.5, 26.3, 35.3, 26.2, 35, 24.7, 35, 23.5, 35.2], [32.3, 34.8, 32.9, 35.4, 34.6, 35.7, 34, 35, 33, 34.6],
  // Africa
  [-17, 21, -16, 24, -14, 26.5, -12, 28, -9.8, 30, -9.5, 32.5, -6.8, 34, -5.9, 35.8, -2, 35.1, 1, 36.5, 5, 36.9, 9.8, 37.3, 11, 36.8, 10.2, 34.5,
    11.5, 33, 15.2, 32.3, 19.5, 30.5, 20, 32, 22, 32.9, 25, 31.8, 29, 30.9, 32, 31.3, 34.2, 31.3, 34.9, 29.5, 34.3, 27.8, 33.8, 27.2, 35.5, 24,
    37.3, 21, 38.5, 18, 39.8, 15.5, 41.7, 13.5, 43.3, 12.5, 44, 10.5, 51.2, 11.8, 51, 10.5, 49.5, 6.5, 47, 3, 43.5, -0.5, 41, -2.5, 39.5, -5, 39, -8,
    40.5, -10.5, 40.5, -15, 37, -17.5, 35, -20, 35.5, -24, 32.8, -26, 32.5, -28.5, 30.5, -31, 27.5, -33.5, 25, -34, 22, -34.3, 20, -34.8, 18.4, -34.2,
    17.9, -32.5, 15.5, -27, 14.5, -23, 12, -18, 11.8, -16, 13.6, -12, 13, -9, 12, -6, 11.8, -3.8, 9.3, -1, 9.5, 2, 9.8, 4, 8.5, 4.5, 5.8, 4.3, 4.5, 6.3,
    2, 6.2, -2, 4.8, -7.5, 4.4, -9, 5, -11.5, 6.9, -13.3, 8.8, -15, 11, -16.7, 12.5, -17.5, 14.7, -16.5, 16.2, -16.1, 19],
  [49.3, -12, 50.5, -15.5, 49.6, -17, 48.5, -20.5, 47.2, -24.8, 45.2, -25.5, 44, -23.5, 43.3, -21.5, 44.3, -19, 44, -17, 46.3, -15.6, 48, -13.5], // Madagascar
  // Asia-Pacific islands
  [79.8, 6.1, 81.7, 6.3, 81.9, 7.8, 80.3, 9.8, 79.8, 8], // Sri Lanka
  [130, 31.3, 131.5, 31.4, 132, 33.8, 135, 33.6, 136.8, 34.3, 139, 34.7, 140.9, 35.7, 141, 38.3, 142, 39.5, 141.4, 41.4, 140, 40.6, 139.8, 39,
    138.5, 37.4, 136.8, 37.2, 135.4, 35.6, 133, 35.5, 131, 34.4, 129.6, 33.2], // Japan
  [140, 41.5, 141.2, 41.8, 143.3, 42, 145.5, 43.3, 144.8, 44, 141.8, 45.4, 141.6, 43.2, 140.3, 43.2], // Hokkaido
  [142, 46.2, 143.5, 49, 144.5, 49.3, 143, 52, 143.2, 54.3, 142.5, 54.3, 142.2, 51, 141.8, 48.5], // Sakhalin
  [120.1, 23, 121, 22, 121.9, 24.6, 121.5, 25.3, 120.6, 24.5], // Taiwan
  [108.6, 19.2, 110, 20.1, 111, 19.6, 110.2, 18.3, 109, 18.4], // Hainan
  [120, 18.5, 122.2, 18.5, 122, 16, 121.6, 14, 124, 13, 126.3, 9, 126.2, 6.3, 125.4, 5.6, 124, 6.9, 122, 7, 122.3, 8.2, 123.7, 10.8, 121.9, 12.2,
    120.3, 14.5, 120.6, 16], // Philippines
  [95.3, 5.6, 97.5, 5.2, 100.4, 2.2, 103.8, -1, 106, -3.2, 106, -5.8, 104.5, -5.9, 102.3, -4, 100.8, -1.5, 98.7, 1.7], // Sumatra
  [105.2, -6.8, 106.1, -6, 108.3, -6.2, 110.4, -6.9, 112.6, -6.9, 114.6, -7.8, 114.4, -8.8, 111, -8.2, 108, -7.8], // Java
  [109, 1.5, 109.6, -1, 110.3, -2.9, 113, -3.2, 114.5, -4, 116.5, -3, 116, -0.5, 117.6, 1, 118.8, 1, 117.5, 4.3, 119.2, 5.3, 117, 7, 116, 6, 115.3, 4.8,
    113, 3.2, 111, 1.8, 110, 1.8], // Borneo
  [119.4, -5.5, 120.5, -5.5, 121, -2.6, 123.3, -0.9, 124.9, 1.5, 120.5, 0.8, 119.7, 0], // Sulawesi
  [131, -1, 134, -0.8, 138, -1.6, 141, -2.6, 145.5, -4.5, 147.5, -6, 150, -10.6, 146, -8.2, 143.5, -9, 141, -9.2, 138.5, -8.4, 137.8, -5.3, 135, -4.4,
    132.3, -4, 132, -2.8], // New Guinea
  [113.5, -22, 114, -26, 115, -30, 115, -33.5, 116, -35, 118, -35, 121, -33.8, 124, -33, 126, -32.3, 129, -31.6, 132, -32, 135, -34.8, 136, -33.5,
    137.8, -32.6, 138.5, -35.6, 140, -38, 143.5, -38.8, 146.5, -39, 150, -37.5, 150.1, -35.5, 151.3, -33.5, 153, -31, 153.5, -28, 153, -25.3, 150.8, -22.5,
    149, -20.5, 146.3, -19, 145.4, -15, 143.5, -14, 142.5, -10.7, 141.5, -13, 141.6, -16.3, 140, -17.7, 137, -16, 135.5, -14.8, 136.8, -12.2, 132.5, -11.4,
    130.2, -12.4, 129.5, -15, 127, -14, 125, -15.5, 122.5, -17, 121.5, -19, 119, -20, 116.7, -20.6, 114.2, -21.8], // Australia
  [144.6, -40.7, 148.3, -41, 148, -43.2, 146, -43.6, 145, -42], // Tasmania
  [172.7, -34.4, 174.5, -35.8, 176, -37.5, 178.5, -37.7, 177, -39.3, 176.8, -40.5, 175.2, -41.6, 174.6, -39.8, 173.8, -39.2, 174.6, -37.2, 173, -35.2],
  [172.7, -40.5, 174.3, -41.7, 173, -43.8, 171.2, -44.5, 169, -46.6, 166.5, -46, 168.3, -44, 171, -42], // New Zealand
  [-180, -90, 180, -90, 180, -77, 165, -72, 140, -66.5, 100, -66, 60, -66.5, 30, -69.5, 0, -70, -20, -73, -30, -76, -45, -78, -60, -75, -62, -66,
    -57, -63.3, -64, -66, -68, -70, -75, -72.5, -100, -73.5, -140, -75, -160, -78, -180, -78], // Antarctica
];
const SEAS = [
  [27.9, 42.7, 28, 41.6, 29, 41.2, 31.3, 41.1, 33.4, 42, 35.2, 42, 38.3, 40.9, 40.2, 41, 41.6, 41.6, 41.7, 42.6, 40, 43.4, 38.3, 44.4, 37.3, 45.2,
    38, 46, 39.2, 47.2, 37, 46.9, 35, 46.2, 34.8, 45.7, 35.5, 45.1, 33.6, 44.4, 32.5, 45.4, 33.5, 46, 31.7, 46.6, 30.7, 46.4, 29.7, 45.4, 28.7, 44.2, 28, 43.4],
  [47, 44.9, 48.6, 46.6, 50.3, 47, 51.4, 47.1, 53, 46.8, 53.2, 45.3, 51.3, 44.6, 50.4, 44.4, 51.4, 43.2, 52.7, 42.5, 52.9, 41.2, 53.9, 40.3, 53.9, 38.9,
    53.9, 37.3, 51.6, 36.8, 50.2, 37.4, 49.1, 37.6, 48.9, 38.4, 49.4, 40.2, 49.6, 40.6, 48.6, 41.8, 47.5, 43, 47.4, 44],
];

const DEG = Math.PI / 180;
const vec = (lat, lon) => new THREE.Vector3(Math.cos(lat * DEG) * Math.sin(lon * DEG), Math.sin(lat * DEG), Math.cos(lat * DEG) * Math.cos(lon * DEG));
// layered sine noise: bends the coastlines and breaks up the land tone so nothing reads as traced
const nz = (a, b) => Math.sin(a * 0.21 + b * 0.13) * 0.55 + Math.sin(a * 0.53 - b * 0.31 + 1.3) * 0.3 + Math.sin(b * 0.87 + a * 0.71 + 4.1) * 0.15;

let MASK = null;
function landMask() {
  if (MASK) return MASK;
  const MW = 720, MH = 360;
  const layer = (draw) => {
    const c = document.createElement('canvas'); c.width = MW; c.height = MH;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#000'; draw(g);
    return g.getImageData(0, 0, MW, MH).data;
  };
  const poly = (g, p) => { g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo((p[i] + 180) * 2, (90 - p[i + 1]) * 2); g.closePath(); g.fill(); };
  const land = layer(g => { LAND.forEach(p => poly(g, p)); g.globalCompositeOperation = 'destination-out'; SEAS.forEach(p => poly(g, p)); });
  // every known place keeps a little ground under its pin, even after the noise bends the coast
  const pins = layer(g => { for (const k in PLACES) { const [la, lo] = PLACES[k]; g.beginPath(); g.arc((lo + 180) * 2, (90 - la) * 2, 2.2, 0, 7); g.fill(); } });
  const at = (px, la, lo) => px[(clamp(Math.floor((90 - la) * 2), 0, MH - 1) * MW + Math.floor((((lo + 180) % 360 + 360) % 360) * 2)) * 4 + 3] > 127;
  MASK = (lat, lon) => at(pins, lat, lon) || at(land, lat + 0.9 * nz(lon, lat), lon + 1.3 * nz(lat + 31, lon - 17));
  return MASK;
}

const key = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
function locate(raw, fallback) {
  const full = String(raw || '').trim() || fallback;
  let name = full.split(',')[0].trim().slice(0, 22);
  if (name === name.toLowerCase()) name = name.replace(/(^|\s)\S/g, c => c.toUpperCase());
  for (let k of [full, ...full.split(',')].map(key)) {
    k = ALIAS[k] || k;
    if (PLACES[k]) return { name, lat: PLACES[k][0], lon: PLACES[k][1] };
  }
  // unknown place: a stable spot on land, picked from the name
  let h = 7;
  for (const ch of key(full)) h = (h * 31 + ch.charCodeAt(0)) % 1000003;
  const land = landMask();
  for (let i = 0; i < 400; i++) {
    const lat = lerp(-35, 62, rand(h + i * 17)), lon = lerp(-125, 150, rand(h * 3 + i * 29));
    if (land(lat, lon)) return { name, lat, lon };
  }
  return { name, lat: 20, lon: 10 };
}

// sRGB hex helpers
const rgb = h => { const n = parseInt(h.slice(1).replace(/^(.)(.)(.)$/, '$1$1$2$2$3$3'), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const mixHex = (a, b, p) => '#' + rgb(a).map((v, i) => Math.round(lerp(v, rgb(b)[i], p)).toString(16).padStart(2, '0')).join('');
const rgba = (h, a) => `rgba(${rgb(h).join(',')},${a})`;
const lum = h => { const [r, g, b] = rgb(h); return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; };

const DOT_VS = /* glsl */`
attribute vec3 aC; attribute vec2 aUv; attribute float aK;
uniform vec3 uO; uniform float uF;
varying vec2 vUv; varying float vA; varying float vK;
void main() {
  // dots pop in on a wave that spreads out from the departure city
  float l = clamp((uF - acos(clamp(dot(aC, uO), -1.0, 1.0))) / 0.18, 0.0, 1.0), q = l - 1.0;
  float s = 1.0 + 2.70158 * q * q * q + 1.70158 * q * q;
  vec3 c = aC * 1.0015;
  vec4 mc = modelViewMatrix * vec4(c, 1.0);
  float facing = dot(normalize(normalMatrix * aC), normalize(-mc.xyz));
  vA = smoothstep(0.06, 0.5, facing) * step(0.0001, l);   // soft horizon, no moire at the limb
  vUv = aUv; vK = aK;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(c + (position - c) * s, 1.0);
}`;
const DOT_FS = /* glsl */`
uniform vec3 uLand; uniform vec3 uSea; uniform float uSeaA;
varying vec2 vUv; varying float vA; varying float vK;
void main() {
  float r = length(vUv), aa = max(fwidth(r), 0.02);
  float land = step(0.01, vK);
  float alpha = (1.0 - smoothstep(1.0 - aa, 1.0, r)) * vA * mix(uSeaA, vK, land);
  if (alpha < 0.003) discard;
  gl_FragColor = vec4(mix(uSea, uLand, land), alpha);
  #include <colorspace_fragment>
}`;
const BODY_VS = /* glsl */`
varying vec3 vN; varying vec3 vV;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;
const BODY_FS = /* glsl */`
uniform vec3 uLit; uniform vec3 uShade; uniform vec3 uRim; uniform float uRimA;
varying vec3 vN; varying vec3 vV;
void main() {
  vec3 n = normalize(vN);
  float lit = clamp(dot(n, normalize(vec3(-0.45, 0.75, 0.5))) * 0.5 + 0.5, 0.0, 1.0);
  float f = 1.0 - clamp(dot(n, normalize(vV)), 0.0, 1.0);
  gl_FragColor = vec4(mix(mix(uShade, uLit, lit), uRim, pow(f, 8.0) * uRimA), 1.0);
  #include <colorspace_fragment>
}`;
const HALO_VS = /* glsl */`
uniform float uS; varying vec2 vP;
void main() { vP = position.xy * uS; gl_Position = projectionMatrix * modelViewMatrix * vec4(vP, 0.0, 1.0); }`;
const HALO_FS = /* glsl */`
uniform vec3 uC; uniform float uA; uniform float uRs; uniform float uW; varying vec2 vP;
void main() {
  float x = clamp((length(vP) - uRs) / uW, 0.0, 1.0);
  gl_FragColor = vec4(uC, uA * pow(1.0 - x, 2.4));
  #include <colorspace_fragment>
}`;

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d, B = S.body;
  const shell = cutaway(ctx);
  const dark = lum(S.bg) < 0.5;
  // atmosphere: the second accent, unless the background is itself a strong colour (then a white haze)
  const air2 = (Math.max(...rgb(S.bg)) - Math.min(...rgb(S.bg))) / 255 > 0.4 ? S.ink : S.accent2;
  const from = locate(ctx.content.from, 'London');
  const to = locate(ctx.content.to, key(from.name) === 'berlin' ? 'London' : 'Berlin');

  // ---- route ----
  const a = vec(from.lat, from.lon), b = vec(to.lat, to.lon);
  if (a.angleTo(b) < 0.01) b.copy(vec(to.lat + 1.5, to.lon + 2.5)); // same place twice: still make a hop
  const theta = a.angleTo(b), chord = a.distanceTo(b);
  const mid = a.clone().add(b);
  if (mid.length() < 1e-3) mid.set(0, 1, 0).cross(a);
  mid.normalize();
  const latM = Math.asin(mid.y), lonM = Math.atan2(mid.x, mid.z);
  const N = 160, hMax = clamp(chord * 0.5, 0.02, 0.32);
  const along = s => {
    if (theta < 1e-4) return a.clone();
    const k = Math.sin(theta);
    return a.clone().multiplyScalar(Math.sin((1 - s) * theta) / k).add(b.clone().multiplyScalar(Math.sin(s * theta) / k));
  };
  const air = [], ground = [];
  for (let i = 0; i <= N; i++) {
    const p = along(i / N);
    ground.push(p.clone().multiplyScalar(1.003));
    air.push(p.multiplyScalar(1 + hMax * Math.sin(Math.PI * i / N)));
  }

  // ---- timing ----
  const tA = 0.36 + 0.05 * (d - 2);                      // departure pin
  const t0 = tA + 0.16;                                  // take-off
  const tB = t0 + clamp(0.62 + 0.28 * (d - 2), 0.62, 1.05); // landing
  const tOut = d - 0.22, tRef = (tB + tOut) / 2;          // framing is composed for the middle of the hold

  // ---- three ----
  const canvas = el('canvas', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 1 });
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(window.devicePixelRatio); renderer.setSize(W, H, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.NeutralToneMapping;
  const scene = new THREE.Scene();
  const FOV = 22, tf = Math.tan(FOV * DEG / 2), hh = H / 2;
  const cam = new THREE.PerspectiveCamera(FOV, W / H, 0.01, 50);
  const globe = new THREE.Group(); scene.add(globe);

  // Camera rig. R = apparent globe radius in px. The camera always looks at the globe centre; the globe tilts so
  // the route sits `gap` px under the horizon, and a lens shift parks the route at yM.
  const Hs = (ctx.region && ctx.region.safeH) || H * 0.86;   // TikTok-safe height: route and cards stay above it
  const yM = Math.min(H * 0.55, Hs * 0.5), gap = yM * 0.6, Rmin = Math.min(W * 0.43, H * 0.4);
  const tiltMin = 0.4 * clamp(1 - (theta - 1.1) / 1.2);
  const rig = R => {
    const D = 1 / Math.sin(Math.atan(R * tf / hh));
    const k = Math.max(0, R - gap) * tf / hh;
    let phi = k > 0 ? Math.asin(Math.min(1, k * D / Math.sqrt(1 + k * k))) - Math.atan(k) : 0;
    phi = Math.max(phi, tiltMin);
    const yMs = Math.sin(phi) / (D - Math.cos(phi)) / tf * hh;
    // whole-globe shots centre the globe; close shots park the route at yM under the horizon
    const y = lerp(H * 0.5 - yMs, yM, seg(R / Rmin, 1.15, 2));
    return { D, phi, off: -(y - hh + yMs), scale: hh / ((D - Math.cos(phi)) * tf) };
  };
  let cur = null;
  const pose = (R, yaw) => {
    cur = rig(R);
    globe.rotation.set(latM - cur.phi, -lonM + yaw, 0, 'XYZ');
    globe.updateMatrixWorld(true);
    cam.position.set(0, 0, cur.D); cam.lookAt(0, 0, 0);
    cam.setViewOffset(W, H, 0, cur.off, W, H);
    cam.updateMatrixWorld(true);
    return cur;
  };
  const P = new THREE.Vector3();
  const world = v => P.copy(v).applyMatrix4(globe.matrixWorld);
  const scr = v => { world(v).project(cam); return [(P.x + 1) * W / 2, (1 - P.y) * H / 2]; };
  // is the globe between the camera and this point?
  const hidden = v => {
    world(v);
    const D = cur.D, dz = P.z - D, A2 = P.x * P.x + P.y * P.y + dz * dz, B2 = 2 * D * dz, disc = B2 * B2 - 4 * A2 * (D * D - 1);
    return disc > 0 && (-B2 - Math.sqrt(disc)) / (2 * A2) < 0.995;
  };

  // zoom so the route spans about half the frame, within "whole globe" and "skimming the horizon"
  const target = Math.min(W * 0.6, H * 0.42);
  const Rmax = Math.min(W * 2.7, H * 3.4);
  const span = R => { pose(R, 0); const p = scr(a), q = scr(b); return Math.hypot(p[0] - q[0], p[1] - q[1]); };
  let R1;
  if (span(Rmin) >= target) R1 = Rmin;
  else if (span(Rmax) <= target) R1 = Rmax;
  else { let lo = Rmin, hi = Rmax; for (let i = 0; i < 28; i++) { const m = (lo + hi) / 2; if (span(m) < target) lo = m; else hi = m; } R1 = (lo + hi) / 2; }
  const k1 = rig(R1).scale;                               // px per globe radius at the route, final framing
  const Rs = Math.max(Rmin * 0.85, R1 * 0.58);
  const yaw0 = -Math.min(1.1, 620 / k1), drift = 22 / k1;
  const Rof = t => Math.exp(lerp(Math.log(Rs), Math.log(R1), ease.outCubic(seg(t, 0, tB + 0.3)))) * (1 + 0.05 * (t - tRef));
  const yawOf = t => yaw0 * (1 - ease.outCubic(seg(t, 0, t0 + 0.5))) + drift * (t - tRef);

  // which part of the sphere is ever on screen: only that gets dots
  const ray = new THREE.Raycaster(), ball = new THREE.Sphere(new THREE.Vector3(), 1), hit = new THREE.Vector3(), inv = new THREE.Matrix4();
  let cap = 0;
  for (let t = 0; t <= d + 1e-6; t += d / 16) {
    pose(Rof(t), yawOf(t)); inv.copy(globe.matrixWorld).invert();
    for (let i = 0; i <= 8; i++) for (let j = 0; j <= 14; j++) {
      ray.setFromCamera({ x: i / 4 - 1, y: j / 7 - 1 }, cam);
      if (ray.ray.intersectSphere(ball, hit)) cap = Math.max(cap, hit.applyMatrix4(inv).normalize().angleTo(mid));
    }
  }
  cap = Math.min(Math.PI, cap + 0.08);

  // ---- dots: latitude rows, sized for the hero framing ----
  const land = landMask();
  let sp = 20 * Math.max(0.6, H / 1920) / k1;
  sp = Math.max(sp, Math.sqrt(2 * Math.PI * (1 - Math.cos(cap)) / 150000));
  const cosCap = Math.cos(cap), rows = Math.round(Math.PI / sp);
  const C = [], K = [];
  for (let r = 0; r <= rows; r++) {
    const lat = -90 + r * 180 / rows, cl = Math.cos(lat * DEG), sl = Math.sin(lat * DEG);
    const n = Math.max(1, Math.round(2 * Math.PI * cl / sp));
    for (let j = 0; j < n; j++) {
      const lon = -180 + (j + (r % 2) * 0.5) * 360 / n, x = cl * Math.sin(lon * DEG), z = cl * Math.cos(lon * DEG);
      if (x * mid.x + sl * mid.y + z * mid.z < cosCap) continue;
      C.push(lat, lon);
      K.push(land(lat, lon) ? 0.72 + 0.28 * (0.5 + 0.5 * nz(lat * 2.3 + 11, lon * 1.7)) : 0);
    }
  }
  const nd = K.length;
  const pos = new Float32Array(nd * 12), cen = new Float32Array(nd * 12), uvs = new Float32Array(nd * 8), kind = new Float32Array(nd * 4), idx = new Uint32Array(nd * 6);
  const UV = [-1, -1, 1, -1, 1, 1, -1, 1];
  for (let i = 0; i < nd; i++) {
    const la = C[i * 2] * DEG, lo = C[i * 2 + 1] * DEG, k = K[i];
    const c = [Math.cos(la) * Math.sin(lo), Math.sin(la), Math.cos(la) * Math.cos(lo)];
    const e = [Math.cos(lo), 0, -Math.sin(lo)], n = [-Math.sin(la) * Math.sin(lo), Math.cos(la), -Math.sin(la) * Math.cos(lo)];
    const rr = (k ? 0.36 : 0.15) * sp;
    for (let v = 0; v < 4; v++) {
      const u = UV[v * 2], w = UV[v * 2 + 1], o = (i * 4 + v) * 3;
      for (let ax = 0; ax < 3; ax++) { pos[o + ax] = c[ax] * 1.0015 + (e[ax] * u + n[ax] * w) * rr; cen[o + ax] = c[ax]; }
      uvs[(i * 4 + v) * 2] = u; uvs[(i * 4 + v) * 2 + 1] = w; kind[i * 4 + v] = k;
    }
    idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
  }
  const dotGeo = new THREE.BufferGeometry();
  dotGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  dotGeo.setAttribute('aC', new THREE.BufferAttribute(cen, 3));
  dotGeo.setAttribute('aUv', new THREE.BufferAttribute(uvs, 2));
  dotGeo.setAttribute('aK', new THREE.BufferAttribute(kind, 1));
  dotGeo.setIndex(new THREE.BufferAttribute(idx, 1));
  const col = h => ({ value: new THREE.Color(h) });
  const dotMat = new THREE.ShaderMaterial({
    vertexShader: DOT_VS, fragmentShader: DOT_FS, transparent: true, depthWrite: false,
    uniforms: { uO: { value: a.clone() }, uF: { value: 0 }, uLand: col(S.muted), uSea: col(S.muted), uSeaA: { value: 0.22 } },
  });
  const dots = new THREE.Mesh(dotGeo, dotMat); dots.frustumCulled = false; globe.add(dots);
  const bodyMat = new THREE.ShaderMaterial({
    vertexShader: BODY_VS, fragmentShader: BODY_FS,
    uniforms: {
      uLit: col(mixHex(S.bg, S.ink, dark ? 0.1 : 0.015)), uShade: col(mixHex(S.bg, S.ink, dark ? 0.035 : 0.075)),
      uRim: col(air2), uRimA: { value: dark ? 0.35 : 0.22 },
    },
  });
  const body = new THREE.Mesh(new THREE.SphereGeometry(1, 128, 96), bodyMat); globe.add(body);
  const haloMat = new THREE.ShaderMaterial({
    vertexShader: HALO_VS, fragmentShader: HALO_FS, transparent: true, depthWrite: false,
    uniforms: { uC: col(air2), uA: { value: dark ? 0.3 : 0.16 }, uRs: { value: 1 }, uW: { value: 0.1 }, uS: { value: 1.1 } },
  });
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), haloMat); halo.renderOrder = -1; scene.add(halo);

  // ---- 2D layer: route, pins, connectors ----
  const dpr = window.devicePixelRatio || 1;
  const ov = el('canvas', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 4 });
  ov.width = Math.round(W * dpr); ov.height = Math.round(H * dpr);
  const g = ov.getContext('2d');
  const hot = mixHex(S.accent, '#ffffff', 0.7);

  // ---- name cards ----
  const fs0 = Math.round(clamp(Math.min(W, H * 0.9) * 0.074, 44, 66));
  const card = (name, bg, fg) => {
    const ls = B.ls * fs0;
    const fs = Math.min(fs0, fs0 * (W * 0.5) / (textWidth(name, fs0, B.font, B.weight) + name.length * ls));
    const tw = textWidth(name, fs, B.font, B.weight) + name.length * B.ls * fs;
    const h = Math.round(fs0 * 1.62), w = Math.ceil(tw + fs0 * 1.04);
    const root = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: w + 'px', height: h + 'px', borderRadius: Math.round(h * 0.28) + 'px',
      background: bg, overflow: 'hidden', zIndex: 6, display: 'none', willChange: 'transform',
      boxShadow: dark ? 'none' : '0 14px 34px rgba(15,15,30,.16), 0 2px 6px rgba(15,15,30,.08)' });
    const tx = el('div', root, { position: 'absolute', left: '0', top: '0', width: w + 'px', height: h + 'px', lineHeight: h + 'px', textAlign: 'center',
      color: fg, fontFamily: `"${B.font}"`, fontWeight: B.weight, fontSize: fs + 'px', letterSpacing: B.ls + 'em', whiteSpace: 'nowrap' });
    tx.textContent = name;
    return { root, tx, w, h, bg };
  };
  const cards = [card(from.name, S.ink, S.bg), card(to.name, S.accent, S.onBand)];

  // lay the cards out once, at the hero framing: each sits off its pin, away from the arc and a little below
  pose(Rof(tRef), yawOf(tRef));
  // the arch is built on screen: the projected ground track, pushed out along the chord's normal. Lifting the
  // route in 3D alone looks flat when the camera is above it, and hooks back on itself on north-south routes.
  let side = 1;
  {
    const p = scr(a), q = scr(b), o = scr(new THREE.Vector3()), l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    const nx = -(q[1] - p[1]) / l, ny = (q[0] - p[0]) / l, mx = (p[0] + q[0]) / 2 - o[0], my = (p[1] + q[1]) / 2 - o[1], ml = Math.hypot(mx, my) || 1;
    // outward from the globe, and upward when that's a toss-up
    side = (nx * mx + ny * my) / ml - ny * 0.5 >= 0 ? 1 : -1;
  }
  const arch = (base) => {
    const p = base[0], q = base[N], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    const nx = -(q[1] - p[1]) / l * side, ny = (q[0] - p[0]) / l * side, lift = clamp(l * 0.34, 70, 330);
    return base.map((b, i) => { const k = lift * Math.sin(Math.PI * i / N); return [b[0] + nx * k, b[1] + ny * k]; });
  };
  const pins = [scr(a), scr(b)], apex = arch(ground.map(scr))[N / 2];
  const lay = pins.map((p, i) => {
    let dx = p[0] - apex[0], dy = p[1] - apex[1], l = Math.hypot(dx, dy) || 1;
    dx = dx / l; dy = dy / l + 0.6; l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
    const c = cards[i], reach = 40 + Math.min(c.w / 2 / Math.max(1e-3, Math.abs(dx)), c.h / 2 / Math.max(1e-3, Math.abs(dy)));
    return { x: p[0] + dx * reach, y: p[1] + dy * reach, dx, dy, c };
  });
  // keep them apart and inside the frame
  const [L0, L1] = lay, ox = (L0.c.w + L1.c.w) / 2 + 24 - Math.abs(L0.x - L1.x), oy = (L0.c.h + L1.c.h) / 2 + 16 - Math.abs(L0.y - L1.y);
  if (ox > 0 && oy > 0) {
    if (ox < oy * 2.5) { const s = L0.x <= L1.x ? -1 : 1; L0.x += s * ox / 2; L1.x -= s * ox / 2; }
    else { const s = L0.y <= L1.y ? -1 : 1; L0.y += s * oy / 2; L1.y -= s * oy / 2; }
  }
  const M0 = W * 0.045;
  lay.forEach((L, i) => {
    L.x = clamp(L.x, M0 + L.c.w / 2, W - M0 - L.c.w / 2); L.y = clamp(L.y, H * 0.06 + L.c.h / 2, Math.min(H * 0.94, Hs - 12) - L.c.h / 2);
    L.ox = L.x - pins[i][0]; L.oy = L.y - pins[i][1];
  });

  // tangent-plane circle on the globe (pins and ripples lie flat on the surface)
  const east = v => new THREE.Vector3(v.z, 0, -v.x).normalize();
  const tangents = [a, b].map(v => { const e = east(v); return { e, n: v.clone().cross(e).negate() }; });
  const flatCircle = (v, T, rw, rad) => {
    const [cx, cy] = scr(v), [ex, ey] = scr(v.clone().addScaledVector(T.e, rw)), [nx, ny] = scr(v.clone().addScaledVector(T.n, rw));
    g.save(); g.transform(ex - cx, ey - cy, nx - cx, ny - cy, cx, cy);
    g.beginPath(); g.arc(0, 0, rad, 0, Math.PI * 2); g.restore();
  };
  const pinW = 19 / k1;

  const drawRoute = t => {
    const fly = ease.inOutCubic(seg(t, t0, tB)), land = seg(t, tB, tB + 0.35);
    if (t < t0) return;
    const base = ground.map(scr), sky = arch(base);
    const gs = ground.map((v, i) => (hidden(v) ? null : base[i])), ps = air.map((v, i) => (hidden(v) ? null : sky[i]));
    const end = fly * N, last = Math.floor(end), fr = end - last;
    const headAt = (arr) => { const p = arr[last], q = arr[Math.min(N, last + 1)]; return p && q ? [lerp(p[0], q[0], fr), lerp(p[1], q[1], fr)] : p; };
    const trace = (arr) => {
      g.beginPath(); let pen = false;
      for (let i = 0; i <= last; i++) { const p = arr[i]; if (!p) { pen = false; continue; } pen ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); pen = true; }
      const h = headAt(arr); if (h && pen) g.lineTo(h[0], h[1]);
    };
    g.lineCap = 'round'; g.lineJoin = 'round';
    // shadow of the flight path on the ground: a dotted track
    trace(gs); g.setLineDash([0.01, 15]); g.lineWidth = 5; g.strokeStyle = rgba(S.ink, dark ? 0.5 : 0.4); g.stroke(); g.setLineDash([]);
    // glow, then the line itself: thin at the tail, swelling toward the head while in flight
    trace(ps); g.shadowColor = rgba(S.accent, dark ? 0.9 : 0.6); g.shadowBlur = 26 * dpr; g.lineWidth = 6; g.strokeStyle = S.accent; g.stroke();
    g.shadowBlur = 0;
    g.strokeStyle = S.accent;
    for (let i = 0; i < last + 1 && i < N; i++) {
      const p = ps[i], q = i === last ? headAt(ps) : ps[i + 1];
      if (!p || !q) continue;
      const s = i / N, swell = 1 - Math.min(1, Math.max(0, (fly - s) / 0.45));
      g.lineWidth = lerp(4 + 5 * swell, 7, land);
      g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.stroke();
    }
    // a soft light that keeps running along the route after landing
    if (t > tB + 0.25) {
      const u = ((t - tB - 0.25) / 1.25) % 1, i0 = Math.floor(Math.max(0, u - 0.14) * N), i1 = Math.floor(u * N);
      g.beginPath(); let pen = false;
      for (let i = i0; i <= i1; i++) { const p = ps[i]; if (!p) { pen = false; continue; } pen ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); pen = true; }
      g.globalAlpha = Math.sin(Math.PI * u) * 0.9; g.strokeStyle = hot; g.lineWidth = 3.5; g.stroke(); g.globalAlpha = 1;
    }
    // the travelling head
    const hr = 12 * ease.outBack(seg(t, t0, t0 + 0.2), 2) * (1 - ease.inCubic(seg(t, tB, tB + 0.2)));
    const h = headAt(ps);
    if (h && hr > 0.3) {
      const gr = g.createRadialGradient(h[0], h[1], 0, h[0], h[1], hr * 5.5);
      gr.addColorStop(0, rgba(S.accent, dark ? 0.6 : 0.45)); gr.addColorStop(1, rgba(S.accent, 0));
      g.fillStyle = gr; g.beginPath(); g.arc(h[0], h[1], hr * 5.5, 0, Math.PI * 2); g.fill();
      g.fillStyle = S.accent; g.beginPath(); g.arc(h[0], h[1], hr, 0, Math.PI * 2); g.fill();
      g.fillStyle = hot; g.beginPath(); g.arc(h[0], h[1], hr * 0.45, 0, Math.PI * 2); g.fill();
    }
  };

  const drawPin = (t, i, tp) => {
    const v = [a, b][i], T = tangents[i], L = lay[i], C = cards[i], color = i ? S.accent : S.ink;
    const vis = t >= tp && !hidden(v);
    const p = scr(v);
    if (!vis) { C.root.style.display = 'none'; return; }
    // ripples
    for (let k = 0; tp + k * 0.95 < d; k++) {
      const e = seg(t, tp + k * 0.95, tp + k * 0.95 + 1.1);
      if (e <= 0 || e >= 1) continue;
      flatCircle(v, T, pinW, 1.3 + 3.4 * ease.outCubic(e));
      g.lineWidth = 3; g.strokeStyle = rgba(color, Math.pow(1 - e, 1.5) * 0.75); g.stroke();
    }
    // connector to the card
    const cx = p[0] + L.ox, cy = p[1] + L.oy;
    let dx = cx - p[0], dy = cy - p[1]; const dl = Math.hypot(dx, dy) || 1; dx /= dl; dy /= dl;
    const edge = Math.min(C.w / 2 / Math.max(1e-3, Math.abs(dx)), C.h / 2 / Math.max(1e-3, Math.abs(dy)));
    const len = Math.max(0, dl - edge - 22) * ease.outCubic(seg(t, tp + 0.04, tp + 0.24));
    if (len > 1) {
      g.beginPath(); g.moveTo(p[0] + dx * 22, p[1] + dy * 22); g.lineTo(p[0] + dx * (22 + len), p[1] + dy * (22 + len));
      g.lineWidth = 3; g.lineCap = 'round'; g.strokeStyle = C.bg; g.stroke();
    }
    // the pin: a disc lying on the surface, ringed in the background colour
    const k = Math.max(0, spring(t - tp, 3, 0.42));
    flatCircle(v, T, pinW, 1.45 * k); g.fillStyle = S.bg; g.fill();
    flatCircle(v, T, pinW, k); g.fillStyle = color; g.fill();
    // card
    const tc = tp + 0.12;
    if (t < tc) { C.root.style.display = 'none'; return; }
    const sk = spring(t - tc, 2.4, 0.55), s = C.root.style;
    s.display = ''; s.opacity = clamp((t - tc) * 14);
    s.transformOrigin = `${50 - dx * 50}% ${50 - dy * 50}%`;
    s.transform = `translate(${cx - C.w / 2}px, ${cy - C.h / 2}px) scale(${0.6 + 0.4 * sk})`;
    C.tx.style.transform = `translateY(${(1 - ease.outCubic(seg(t, tc + 0.02, tc + 0.3))) * C.h * 0.7}px)`;
  };

  return {
    sounds: [{ t: tA, s: 'pop-dry' }, { t: tB, s: 'pop-dry' }], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      const r = pose(Rof(t), yawOf(t));
      dotMat.uniforms.uF.value = 0.04 + Math.pow(Math.max(0, t) / 0.6, 1.25) * (cap + 0.25);
      const rs = 1 / Math.cos(Math.asin(1 / r.D)), hw = 90 * r.D * tf / hh;
      haloMat.uniforms.uRs.value = rs; haloMat.uniforms.uW.value = hw; haloMat.uniforms.uS.value = rs + hw;
      renderer.render(scene, cam);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, W, H);
      drawRoute(t);
      drawPin(t, 0, tA);
      drawPin(t, 1, tB);
    },
    dispose() {
      renderer.dispose(); renderer.forceContextLoss();
      dotGeo.dispose(); dotMat.dispose(); body.geometry.dispose(); bodyMat.dispose(); halo.geometry.dispose(); haloMat.dispose();
    },
  };
}
