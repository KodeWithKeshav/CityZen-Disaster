jest.mock('../hazardMeasurementStore', () => ({ recordHazardMeasurement: jest.fn().mockResolvedValue(undefined) }));

const { recordHazardMeasurement } = require('../hazardMeasurementStore');
const { recordDetectionBasedMeasurement } = require('../detectionMeasurement');
const { detectionCountSeverity } = require('../severityIndex');
const { getHazardClass, HAZARD_CLASSES } = require('../hazardClassConfig');

describe('hazard class reclassification', () => {
  test('garbage dumping is growing (accumulates), not transient (fades)', () => {
    expect(getHazardClass('garbage_dumping')).toBe(HAZARD_CLASSES.GROWING_TIME);
    expect(getHazardClass('illegal_dumping')).toBe(HAZARD_CLASSES.GROWING_TIME);
  });

  test('stray animals remain transient', () => {
    expect(getHazardClass('stray_cattle')).toBe(HAZARD_CLASSES.TRANSIENT);
  });

  test('road_waterlogging is growing_time, not chronic', () => {
    expect(getHazardClass('road_waterlogging')).toBe(HAZARD_CLASSES.GROWING_TIME);
  });
});

describe('detectionCountSeverity', () => {
  test('more detected instances increases severity above baseline', () => {
    const base = 0.3;
    expect(detectionCountSeverity(base, 1)).toBeCloseTo(base, 5);
    expect(detectionCountSeverity(base, 3)).toBeGreaterThan(detectionCountSeverity(base, 1));
  });
});

describe('recordDetectionBasedMeasurement', () => {
  beforeEach(() => recordHazardMeasurement.mockClear());

  test('records a measurement when the category has a matching detection', async () => {
    const recorded = await recordDetectionBasedMeasurement({
      complaintId: 'c1',
      category: 'road_waterlogging',
      imageValidation: { detections: [{ class: 'road_waterlogging', instance_count: 2, confidence: 0.8 }] },
      source: 'initial_report',
    });

    expect(recorded).toBe(true);
    expect(recordHazardMeasurement).toHaveBeenCalledTimes(1);
    const call = recordHazardMeasurement.mock.calls[0][0];
    expect(call.complaintId).toBe('c1');
    expect(call.trustRho).toBeLessThan(0.5); // deliberately low-trust proxy
    expect(call.severityX).toBeGreaterThan(0);
  });

  test('does nothing for a non-growing-time category', async () => {
    const recorded = await recordDetectionBasedMeasurement({
      complaintId: 'c2',
      category: 'fallen_tree', // chronic, not growing_time
      imageValidation: { detections: [{ class: 'fallen_tree', instance_count: 1 }] },
      source: 'initial_report',
    });
    expect(recorded).toBe(false);
    expect(recordHazardMeasurement).not.toHaveBeenCalled();
  });

  test('does nothing when no matching detection is present in the photo', async () => {
    const recorded = await recordDetectionBasedMeasurement({
      complaintId: 'c3',
      category: 'garbage_dumping',
      imageValidation: { detections: [{ class: 'pothole', instance_count: 1 }] },
      source: 'duplicate_photo',
    });
    expect(recorded).toBe(false);
    expect(recordHazardMeasurement).not.toHaveBeenCalled();
  });
});
