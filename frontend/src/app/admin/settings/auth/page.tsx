import { AuthSection, AuthSecuritySections } from '@/views/admin/Settings';
import { SettingsSubPageView } from '@/views/admin/Settings/shared/SettingsSubPageView';

export default function AdminAuthSettingsPage() {
  return (
    <SettingsSubPageView
      title="Авторизация и безопасность"
      subtitle="Способы входа, двухфакторная аутентификация сотрудников и журнал входов."
    >
      <AuthSection />
      <AuthSecuritySections />
    </SettingsSubPageView>
  );
}
