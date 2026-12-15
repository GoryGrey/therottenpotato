import { describe, expect, test } from 'bun:test';
import {
  PRODUCT_RECORD_CATEGORIES,
  categoryIcon,
  productRecordInfo,
  productVisual,
} from '../preview/ref/parts';

const SOFTWARE_CATEGORIES = [
  'ai-coding-agents',
  'ai-assistants',
  'developer-tools',
  'operating-systems',
  'homelab-software',
  'ai-applications',
  'local-ai-models',
  'ai-subscriptions',
  'hosting',
  'software',
];

describe('software/service record visuals', () => {
  test('every software, service and model category has a record treatment', () => {
    for (const category of SOFTWARE_CATEGORIES) {
      const info = productRecordInfo(category);
      expect(info).not.toBeNull();
      expect(['software', 'service', 'model']).toContain(info!.kind);
      expect(info!.label.length).toBeGreaterThan(3);
    }
    expect(Object.keys(PRODUCT_RECORD_CATEGORIES).length).toBe(SOFTWARE_CATEGORIES.length);
    expect(productRecordInfo('gpus')).toBeNull();
    expect(productRecordInfo(null)).toBeNull();
  });

  test('renders an explicitly labelled category illustration without an image or fake screenshot', () => {
    const html = productVisual({
      name: 'Test Coding Agent',
      media: null,
      category: 'ai-coding-agents',
      size: 'card',
    }).toString();
    expect(html).toContain('rp-pmedia--record');
    expect(html).toContain('rp-precord--software');
    expect(html).toContain('Software record · illustration');
    expect(html).toContain('AI coding agent');
    expect(html).toContain('No verified logo or screenshot on file.');
    expect(html).toContain('role="img"');
    expect(html).toContain('aria-label="AI coding agent category illustration for Test Coding Agent.');
    expect(html).not.toContain('<img');
    expect(html).not.toContain('No verified image');
  });

  test('hero copy names the category illustration and says it is not a product screenshot', () => {
    const html = productVisual({
      name: 'Test Hosting',
      media: null,
      category: 'hosting',
      size: 'hero',
      eager: true,
    }).toString();
    expect(html).toContain('rp-pmedia--hero');
    expect(html).toContain('rp-precord--service');
    expect(html).toContain('Service record · illustration');
    expect(html).toContain('Hosting service. No authorised logo or screenshot is on file');
    expect(html).toContain('not a product screenshot');
    expect(html).not.toContain('<img');
  });

  test('models use the layered motif and hardware keeps its honest photo placeholder', () => {
    const model = productVisual({
      name: 'Test Local Model',
      media: null,
      category: 'local-ai-models',
      size: 'compare',
    }).toString();
    expect(model).toContain('rp-precord--model');
    expect(model).toContain('rp-precord__layers');
    expect(model).toContain('Model record · illustration');

    const hardware = productVisual({
      name: 'Test GPU',
      media: null,
      category: 'gpus',
      size: 'card',
    }).toString();
    expect(hardware).toContain('No verified image');
    expect(hardware).toContain('No verified photo yet. We do not fake one.');
    expect(hardware).not.toContain('rp-pmedia--record');

    const withPhoto = productVisual({
      name: 'Test GPU',
      media: {
        id: 'm1',
        product_id: 'p1',
        kind: 'product_photo',
        storage_key: '/media/products/test.webp',
        external_url: null,
        attribution: 'Test',
        license_name: 'CC BY 4.0',
        width: 800,
        height: 600,
      },
      category: 'gpus',
      size: 'card',
    }).toString();
    expect(withPhoto).toContain('<img');
    expect(withPhoto).toContain('Photograph of Test GPU');
    expect(withPhoto).not.toContain('rp-pmedia--record');
  });

  test('category icons distinguish terminal tools, services and models', () => {
    expect(categoryIcon('developer-tools').toString()).toContain('m7 9 3 3-3 3');
    expect(categoryIcon('hosting').toString()).toContain('M7 18h10');
    expect(categoryIcon('local-ai-models').toString()).toContain('m12 3 9 5-9 5-9-5 9-5Z');
  });
});
