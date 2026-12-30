import { of } from 'rxjs';
import { GuideService } from '../../../core/services/guide/guide.service';
import { GuideManagementComponent } from './guide-management.component';

describe('GuideManagementComponent', () => {
  const service = {
    listAdmin: vi.fn(() => of([])),
    create: vi.fn(() => of({})),
    update: vi.fn(() => of({}))
  };

  function openNewGuide(slug: string): GuideManagementComponent {
    const component = new GuideManagementComponent(service as unknown as GuideService);
    component.open();
    component.form = { ...component.form, slug, title: 'Guide', content: '{"sections": []}' };
    return component;
  }

  beforeEach(() => {
    service.create.mockClear();
  });

  it('refuses a slug the site cannot serve as an address', () => {
    const component = openNewGuide('récupération');

    component.save();

    expect(service.create).not.toHaveBeenCalled();
    expect(component.error).toBe('Le slug n’accepte que des minuscules, des chiffres et des tirets.');
  });

  it('saves a slug typed with capitals and spaces around it in lower case', () => {
    const component = openNewGuide('  Storm-Breaker ');

    component.save();

    expect(service.create).toHaveBeenCalledWith(expect.objectContaining({ slug: 'storm-breaker' }));
  });
});
