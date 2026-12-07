const { rotateGroundOffsetToWorld, projectWorldPosition } = require('./geoProjection');

describe('rotateGroundOffsetToWorld', () => {
  test('facing north: forward becomes north, right becomes east', () => {
    const { eastM, northM } = rotateGroundOffsetToWorld({ rightM: 2, forwardM: 5, headingDeg: 0 });
    expect(eastM).toBeCloseTo(2, 5);
    expect(northM).toBeCloseTo(5, 5);
  });

  test('facing east: forward becomes east, right becomes south (negative north)', () => {
    const { eastM, northM } = rotateGroundOffsetToWorld({ rightM: 2, forwardM: 5, headingDeg: 90 });
    expect(eastM).toBeCloseTo(5, 5);
    expect(northM).toBeCloseTo(-2, 5);
  });

  test('facing south: forward becomes south, right becomes west', () => {
    const { eastM, northM } = rotateGroundOffsetToWorld({ rightM: 2, forwardM: 5, headingDeg: 180 });
    expect(eastM).toBeCloseTo(-2, 5);
    expect(northM).toBeCloseTo(-5, 5);
  });

  test('facing west: forward becomes west, right becomes north', () => {
    const { eastM, northM } = rotateGroundOffsetToWorld({ rightM: 2, forwardM: 5, headingDeg: 270 });
    expect(eastM).toBeCloseTo(-5, 5);
    expect(northM).toBeCloseTo(2, 5);
  });

  test('returns null for any non-finite input', () => {
    expect(rotateGroundOffsetToWorld({ rightM: NaN, forwardM: 5, headingDeg: 0 })).toBeNull();
    expect(rotateGroundOffsetToWorld({ rightM: 1, forwardM: undefined, headingDeg: 0 })).toBeNull();
    expect(rotateGroundOffsetToWorld({ rightM: 1, forwardM: 1, headingDeg: null })).toBeNull();
  });
});

describe('projectWorldPosition', () => {
  test('100m north at the equator shifts latitude by ~0.0009 degrees', () => {
    const { latitude, longitude } = projectWorldPosition({ latitude: 0, longitude: 0, northM: 100, eastM: 0 });
    expect(latitude).toBeCloseTo(100 / 111320, 6);
    expect(longitude).toBeCloseTo(0, 6);
  });

  test('eastward displacement shrinks in longitude degrees away from the equator', () => {
    const atEquator = projectWorldPosition({ latitude: 0, longitude: 0, northM: 0, eastM: 100 });
    const atHighLat = projectWorldPosition({ latitude: 60, longitude: 0, northM: 0, eastM: 100 });
    expect(atHighLat.longitude).toBeGreaterThan(atEquator.longitude);
  });

  test('a round trip through rotate + project recovers a known offset from due north', () => {
    const phone = { latitude: 13.0827, longitude: 80.2707 };
    const { eastM, northM } = rotateGroundOffsetToWorld({ rightM: 0, forwardM: 10, headingDeg: 0 });
    const projected = projectWorldPosition({ ...phone, northM, eastM });
    // 10m due north at this latitude.
    expect(projected.latitude).toBeGreaterThan(phone.latitude);
    expect(projected.longitude).toBeCloseTo(phone.longitude, 5);
    expect((projected.latitude - phone.latitude) * 111320).toBeCloseTo(10, 1);
  });

  test('returns null for any non-finite input', () => {
    expect(projectWorldPosition({ latitude: NaN, longitude: 0, northM: 1, eastM: 1 })).toBeNull();
  });
});
