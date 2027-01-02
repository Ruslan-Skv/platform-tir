import { render } from '@testing-library/react';

import { INSTANCE_SETUP_DISMISSED_KEY, INSTANCE_SETUP_PATH } from '@/shared/config/instance-setup';
import type { CompanyProfile } from '@/shared/types/company-profile';

import { useInstanceSetupRedirect } from './useInstanceSetupRedirect';

const mockReplace = jest.fn();
const mockProfile: Partial<CompanyProfile> = {};
let mockRole: string | undefined = 'SUPER_ADMIN';
let mockAuth: { isAuthenticated: boolean; isLoading: boolean } = {
  isAuthenticated: true,
  isLoading: false,
};

jest.mock('next/navigation', () => ({
  useRouter: () => ({ replace: mockReplace, push: jest.fn() }),
}));
jest.mock('@/features/auth', () => ({
  useAuth: () => ({ ...mockAuth, user: { id: 'u1', role: mockRole } }),
}));
jest.mock('@/shared/lib/contexts/SitePublicConfigContext', () => ({
  useCompanyProfile: () => mockProfile,
}));

function Probe({ pathname }: { pathname: string | null }) {
  useInstanceSetupRedirect(pathname);
  return null;
}

describe('useInstanceSetupRedirect — мастер первого входа для нового экземпляра', () => {
  beforeEach(() => {
    mockProfile.name = '';
    mockRole = 'SUPER_ADMIN';
    mockAuth = { isAuthenticated: true, isLoading: false };
  });

  afterEach(() => {
    jest.clearAllMocks();
    sessionStorage.clear();
  });

  it('пустой профиль и супер-администратор — redirect в мастер', () => {
    render(<Probe pathname="/admin" />);

    expect(mockReplace).toHaveBeenCalledWith(INSTANCE_SETUP_PATH);
  });

  it('заполненный профиль, другая роль или страница мастера — без redirect', () => {
    mockProfile.name = 'Компания';
    render(<Probe pathname="/admin" />);
    expect(mockReplace).not.toHaveBeenCalled();

    jest.clearAllMocks();
    mockProfile.name = '';
    mockRole = 'ADMIN';
    render(<Probe pathname="/admin" />);
    expect(mockReplace).not.toHaveBeenCalled();

    jest.clearAllMocks();
    mockRole = 'SUPER_ADMIN';
    render(<Probe pathname={INSTANCE_SETUP_PATH} />);
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('после «Заполнить позже» до конца сеанса не redirect', () => {
    sessionStorage.setItem(INSTANCE_SETUP_DISMISSED_KEY, '1');

    render(<Probe pathname="/admin" />);

    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('пока авторизация грузится или пользователь не вошёл — не redirect', () => {
    mockAuth = { isAuthenticated: false, isLoading: false };
    render(<Probe pathname="/admin" />);
    expect(mockReplace).not.toHaveBeenCalled();

    jest.clearAllMocks();
    mockAuth = { isAuthenticated: true, isLoading: true };
    render(<Probe pathname="/admin" />);
    expect(mockReplace).not.toHaveBeenCalled();
  });
});
