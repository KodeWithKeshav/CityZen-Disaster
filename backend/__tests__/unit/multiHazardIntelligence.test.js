const { scoreDarkZone } = require('../../services/disaster/multiHazard/darkZoneDetector');
const { analyzeOsrmCorridors, computeRoadNetworkIsolation } = require('../../services/disaster/multiHazard/roadNetworkIsolation');
const {
  estimateVs30FromSlope,
  estimateMmiAllen2012,
  computeAftershockProbability,
  assessSeismicRisk,
} = require('../../services/disaster/multiHazard/seismicRiskService');
const {
  assessLandslideTrigger,
  assessPavementWashout,
  assessLandslideOrWashout,
} = require('../../services/disaster/multiHazard/landslideWashoutService');
const { evaluateCompoundCascades } = require('../../services/disaster/multiHazard/compoundCascadesService');
const { computeAccessibilityIsolation } = require('../../services/disaster/accessibilityIndex');

describe('Feature #1: Information Dark-Zone Detector', () => {
  test('flags a severe hazard over an urban zone with 0 citizen observations as a critical dark zone', () => {
    const zone = scoreDarkZone({
      id: 'alert:1',
      name: 'Red Flood Alert Chennai',
      zoneType: 'hazard_alert',
      alertType: 'flood',
      severity: 'severe',
      latitude: 13.08,
      longitude: 80.27,
      radiusKm: 20,
      observations: [],
      areaType: 'dense_urban',
      iodaOutageMatch: null,
    });
    expect(zone.isDarkZone).toBe(true);
    expect(zone.darkZoneTier).toBe('critical');
    expect(zone.observationCount).toBe(0);
    expect(zone.darkZoneScore).toBeGreaterThanOrEqual(0.72);
  });

  test('marks a zone with >=3 nearby citizen observations as covered, not a dark zone', () => {
    const observations = [
      { location_latitude: 13.081, location_longitude: 80.271 },
      { location_latitude: 13.085, location_longitude: 80.268 },
      { location_latitude: 13.090, location_longitude: 80.275 },
    ];
    const zone = scoreDarkZone({
      id: 'alert:2',
      name: 'Heavy Rain Chennai',
      zoneType: 'hazard_alert',
      alertType: 'weather',
      severity: 'severe',
      latitude: 13.08,
      longitude: 80.27,
      radiusKm: 20,
      observations,
      areaType: 'urban',
    });
    expect(zone.isDarkZone).toBe(false);
    expect(zone.darkZoneTier).toBe('covered');
    expect(zone.observationCount).toBe(3);
  });

  test('boosts score when IODA connectivity outage is detected', () => {
    const base = scoreDarkZone({
      id: 'a',
      name: 'Coastal Cyclone',
      zoneType: 'hazard_alert',
      alertType: 'cyclone',
      severity: 'moderate',
      latitude: 13.08,
      longitude: 80.27,
      radiusKm: 25,
      observations: [{ location_latitude: 13.082, location_longitude: 80.272 }],
      areaType: 'suburban',
    });
    const withIoda = scoreDarkZone({
      id: 'a',
      name: 'Coastal Cyclone',
      zoneType: 'hazard_alert',
      alertType: 'cyclone',
      severity: 'moderate',
      latitude: 13.08,
      longitude: 80.27,
      radiusKm: 25,
      observations: [{ location_latitude: 13.082, location_longitude: 80.272 }],
      areaType: 'suburban',
      iodaOutageMatch: { code: 'IN', name: 'India' },
    });
    expect(withIoda.darkZoneScore).toBeGreaterThan(base.darkZoneScore);
    expect(withIoda.iodaOutageDetected).toBe(true);
  });
});

describe('Feature #2: Compound Road-Network Cut-Set & Ambulance Detour Penalty', () => {
  const facility = { name: 'General Hospital', type: 'hospital', latitude: 13.06, longitude: 80.25 };

  test('detects a single-incident detour when primary corridor passes through incident and alternate corridor is clear', () => {
    const routes = [
      {
        duration: 600, // 10 min
        geometry: { coordinates: [[80.270, 13.080], [80.260, 13.070], [80.250, 13.060]] },
      },
      {
        duration: 1080, // 18 min (+8 min detour)
        geometry: { coordinates: [[80.270, 13.080], [80.290, 13.070], [80.250, 13.060]] },
      },
    ];
    const result = analyzeOsrmCorridors(routes, 13.070, 80.260, [], facility);
    expect(result.available).toBe(true);
    expect(result.isTopologicalCutSet).toBe(false);
    expect(result.isCompoundCutSet).toBe(false);
    expect(result.singleDetourExtraMinutes).toBeCloseTo(8.0, 1);
    expect(result.networkIsolationScore).toBeGreaterThan(0.4);
  });

  test('detects a compound multi-incident cut-set when a second open blocking incident obstructs the only alternate corridor', () => {
    const routes = [
      {
        duration: 600,
        geometry: { coordinates: [[80.270, 13.080], [80.260, 13.070], [80.250, 13.060]] },
      },
      {
        duration: 900,
        geometry: { coordinates: [[80.270, 13.080], [80.290, 13.070], [80.250, 13.060]] },
      },
    ];
    const nearbyBlocker = {
      id: 'inc-other-1',
      hazard_type_code: 'bridge_damage',
      centroid_latitude: 13.070,
      centroid_longitude: 80.290,
      status: 'open',
    };
    const result = analyzeOsrmCorridors(routes, 13.070, 80.260, [nearbyBlocker], facility);
    expect(result.available).toBe(true);
    expect(result.isTopologicalCutSet).toBe(false);
    expect(result.isCompoundCutSet).toBe(true);
    expect(result.compoundingIncidentIds).toContain('inc-other-1');
    expect(result.networkIsolationScore).toBeGreaterThanOrEqual(0.9);
  });

  test('returns applicable=false for non-route-blocking hazards like pothole', async () => {
    const res = await computeRoadNetworkIsolation({
      hazard_type_code: 'pothole',
      centroid_latitude: 13.08,
      centroid_longitude: 80.27,
    });
    expect(res.available).toBe(false);
    expect(res.applicable).toBe(false);
  });

  test('accessibilityIndex prefers precomputed routed networkIsolationScore when available', async () => {
    const dim = await computeAccessibilityIsolation({
      hazard_type_code: 'bridge_damage',
      centroid_latitude: 13.08,
      centroid_longitude: 80.27,
      network_isolation_intel: {
        available: true,
        networkIsolationScore: 0.95,
        basis: 'COMPOUND CUT-SET via OSRM',
      },
    });
    expect(dim.available).toBe(true);
    expect(dim.value).toBeCloseTo(0.95, 3);
    expect(dim.basis).toContain('COMPOUND CUT-SET');
  });
});

describe('Feature #3: Seismic ShakeMap, Vs30 Site Class & Aftershock Secondary-Collapse Risk', () => {
  test('Wald & Allen Vs30 maps flat alluvial plains to soft Class D/E and steep rock to Class B/C', () => {
    const flat = estimateVs30FromSlope(0.05);
    const steep = estimateVs30FromSlope(12);
    expect(['D', 'E']).toContain(flat.siteClass);
    expect(['B', 'C']).toContain(steep.siteClass);
    expect(steep.vs30Ms).toBeGreaterThan(flat.vs30Ms);
  });

  test('Allen et al. (2012) IPE produces higher shaking closer to larger quakes and on soft soil', () => {
    const close = estimateMmiAllen2012(6.5, 15, 10, 'D');
    const far = estimateMmiAllen2012(6.5, 180, 10, 'B');
    expect(close).toBeGreaterThan(far);
    expect(close).toBeGreaterThanOrEqual(6);
  });

  test('Reasenberg-Jones / Omori-Utsu 7-day aftershock probability decays with elapsed time', () => {
    const early = computeAftershockProbability(6.2, 2, 7);
    const late = computeAftershockProbability(6.2, 240, 7);
    expect(early.probability).toBeGreaterThan(late.probability);
    expect(early.probability).toBeGreaterThan(0.3);
  });

  test('flags secondaryCollapseRisk and liquefactionAnomalyFlag for building_damage on soft saturated soil after nearby M6.0 quake', async () => {
    const result = await assessSeismicRisk(
      { hazard_type_code: 'building_damage', centroid_latitude: 13.08, centroid_longitude: 80.27 },
      {
        slopeDeg: 0.1,
        rootWetness: 0.82,
        usgsEvents: [
          {
            id: 'us_test_1',
            mag: 6.0,
            place: '20km E of Chennai',
            timeMs: Date.now() - 4 * 60 * 60 * 1000,
            mmi: 6.5,
            pagerAlert: 'orange',
            latitude: 13.08,
            longitude: 80.42,
            depthKm: 12,
          },
        ],
      }
    );
    expect(result.available).toBe(true);
    expect(result.hasRecentQuake).toBe(true);
    expect(result.secondaryCollapseRisk).toBe(true);
    expect(result.liquefactionAnomalyFlag).toBe(true);
  });
});

describe('Feature #5: Cascading Landslide Trigger & Pothole Washout Acceleration', () => {
  test('steep saturated terrain with heavy rain flags high/critical landslide responder warning', () => {
    const res = assessLandslideTrigger({
      hazardTypeCode: 'blocked_road_debris',
      slopeDeg: 24,
      rootWetness: 0.85,
      cumulativeRainfallMm: 140,
      isHeavyRainExpected: true,
      nearbyQuakeMmi: 5.0,
    });
    expect(res.available).toBe(true);
    expect(['high', 'critical']).toContain(res.riskTier);
    expect(res.responderSafetyWarning).toBe(true);
  });

  test('flat saturated ground stays low landslide risk (floods rather than slides)', () => {
    const res = assessLandslideTrigger({
      hazardTypeCode: 'blocked_road_debris',
      slopeDeg: 1.0,
      rootWetness: 0.9,
      cumulativeRainfallMm: 150,
      isHeavyRainExpected: true,
    });
    expect(res.available).toBe(true);
    expect(res.riskTier).toBe('low');
    expect(res.responderSafetyWarning).toBe(false);
  });

  test('deep geometry-measured pothole on saturated subgrade with incoming rain triggers critical washout risk', () => {
    const res = assessLandslideOrWashout({
      hazardTypeCode: 'pothole',
      rootWetness: 0.88,
      cumulativeRainfallMm: 110,
      isHeavyRainExpected: true,
      retentionTier: 'prolonged',
      geometry: { result: { depthCm: 11.5, areaCm2: 2400 } },
    });
    expect(res.available).toBe(true);
    expect(res.mode).toBe('pavement_washout');
    expect(res.riskTier).toBe('critical');
    expect(res.inputs.potholeDepthCm).toBeCloseTo(11.5, 1);
  });
});

describe('Feature #7: Compound Multi-Hazard & Utility-Environment Cascades', () => {
  test('flags CRITICAL electrocution_cascade when fallen_electric_pole is within 250m of flooded_road', () => {
    const res = evaluateCompoundCascades({
      incident: { id: 'pole-1', hazard_type_code: 'fallen_electric_pole', centroid_latitude: 13.0800, centroid_longitude: 80.2700 },
      nearbyOpenIncidents: [
        { id: 'flood-1', hazard_type_code: 'flooded_road', centroid_latitude: 13.0808, centroid_longitude: 80.2705, status: 'open' },
      ],
      weather: { available: true, currentTempC: 30, maxApparent48hC: 34, maxGust48hKmh: 25, precipitationMm: 0 },
    });
    expect(res.available).toBe(true);
    expect(res.highestSeverity).toBe('critical');
    expect(res.cascades.map((c) => c.type)).toContain('electrocution_cascade');
  });

  test('flags wet_ground_windthrow and post_outage_heat_stress under saturated soil + gusts + extreme heat', () => {
    const res = evaluateCompoundCascades({
      incident: { id: 'pole-2', hazard_type_code: 'fallen_electric_pole', centroid_latitude: 13.08, centroid_longitude: 80.27 },
      nearbyOpenIncidents: [],
      weather: { available: true, currentTempC: 37, maxApparent48hC: 43, maxGust48hKmh: 65, precipitationMm: 0 },
      rootWetness: 0.78,
    });
    const types = res.cascades.map((c) => c.type);
    expect(types).toContain('wet_ground_windthrow');
    expect(types).toContain('post_outage_heat_stress');
  });

  test('flags stagnant_water_health and river_discharge_surge (Copernicus GloFAS) for prolonged warm flood', () => {
    const res = evaluateCompoundCascades({
      incident: { id: 'flood-2', hazard_type_code: 'flooded_road', centroid_latitude: 13.08, centroid_longitude: 80.27 },
      nearbyOpenIncidents: [],
      weather: { available: true, currentTempC: 31, maxTemp48hC: 33, maxApparent48hC: 36, maxGust48hKmh: 20, precipitationMm: 0 },
      glofas: { available: true, peakDischargeM3s: 140, meanDischargeM3s: 35, surgeRatio: 4.0, source: 'Copernicus GloFAS' },
      retentionTier: 'prolonged',
    });
    const types = res.cascades.map((c) => c.type);
    expect(types).toContain('stagnant_water_health');
    expect(types).toContain('river_discharge_surge');
    expect(res.highestSeverity).toBe('critical');
  });
});

