import { Module } from '@nestjs/common';
import { CustomersModule } from './customers/customers.module';
import { ContractDocumentPaymentLinksModule } from './contract-document-payment-links/contract-document-payment-links.module';
import { CrmImportModule } from './crm-import/crm-import.module';
import { CrmDirectionsModule } from './crm-directions/crm-directions.module';
import { MeasurementsModule } from './measurements/measurements.module';
import { MoneyMovementsModule } from './money-movements/money-movements.module';
import { InstallerSettlementsModule } from './installer-settlements/installer-settlements.module';
import { InstallerAdvanceSheetsModule } from './installer-advance-sheets/installer-advance-sheets.module';
import { BankEntriesModule } from './bank-entries/bank-entries.module';
import { CashBookModule } from './cash-book/cash-book.module';
import { SalaryPayoutsModule } from './salary-payouts/salary-payouts.module';
import { BankReconciliationModule } from './bank-reconciliation/bank-reconciliation.module';
import { SalaryModule } from './salary/salary.module';
import { OfficesModule } from './offices/offices.module';
import { ComplexObjectsModule } from './complex-objects/complex-objects.module';
import { TasksModule } from './tasks/tasks.module';
import { PagesModule } from './pages/pages.module';
import { BlogModule } from './blog/blog.module';
import { KnowledgeModule } from './knowledge/knowledge.module';
import { ManufacturersModule } from './catalog/manufacturers/manufacturers.module';
import { CoatingMaterialsModule } from './catalog/coating-materials/coating-materials.module';
import { CanvasTypesModule } from './catalog/canvas-types/canvas-types.module';
import { DoorThicknessesModule } from './catalog/door-thicknesses/door-thicknesses.module';
import { WeatherstripsModule } from './catalog/weatherstrips/weatherstrips.module';
import { ComponentCatalogModule } from './catalog/component-catalog/component-catalog.module';
import { AttributesModule } from './catalog/attributes/attributes.module';
import { SuppliersModule } from './catalog/suppliers/suppliers.module';
import { SuppliersModule as AdminSuppliersModule } from './suppliers/suppliers.module';
import { PartnersModule } from './partners/partners.module';
import { AdminProductsModule } from './catalog/products/admin-products.module';
import { AdminOrdersModule } from './orders/admin-orders.module';
import { AnalyticsModule } from './analytics/analytics.module';
import { MarketingModule } from './marketing/marketing.module';
import { KanbanModule } from './kanban/kanban.module';
import { MessengerModule } from './messenger/messenger.module';
import { RemoteHelpModule } from './remote-help/remote-help.module';
import { MeetingsModule } from './meetings/meetings.module';
import { AdminScreenshotsModule } from './screenshots/screenshots.module';
import { CalendarModule } from './calendar/calendar.module';
import { AdminReviewsModule } from './reviews/admin-reviews.module';
import { AdminNotificationsModule } from './notifications/admin-notifications.module';
import { AdminFormsModule } from './forms/admin-forms.module';
import { AdminLeadsModule } from './leads/admin-leads.module';
import { AdminQuizModule } from './quiz/admin-quiz.module';
import { PhotoModule } from './photo/photo.module';
import { PromotionModule } from './promotions/promotion.module';
import { WindowsModule } from './windows/windows.module';
import { StretchCeilingsModule } from './stretch-ceilings/stretch-ceilings.module';
import { BlindsModule } from './blinds/blinds.module';
import { FurnitureModule } from './furniture/furniture.module';
import { UserCabinetModule } from './user-cabinet/user-cabinet.module';
import { AdminCatalogBlockModule } from './catalog-block/admin-catalog-block.module';
import { AdminAccessModule } from './admin-access/admin-access.module';
import { AdminPresenceModule } from './admin-presence/admin-presence.module';
import { AdminDashboardModule } from './dashboard/admin-dashboard.module';
import { ServiceCatalogModule } from './service-catalog/service-catalog.module';
import { ContractDocumentObjectsModule } from './contract-document-objects/contract-document-objects.module';
import { ContractDocumentPackagesModule } from './contract-document-packages/contract-document-packages.module';
import { InstallersModule } from './installers/installers.module';
import { RecruitmentModule } from './recruitment/recruitment.module';
import { WorkDaysModule } from './work-days/work-days.module';
import { WaybillsModule } from './waybills/waybills.module';
import { InstallationSchedulesModule } from './installation-schedules/installation-schedules.module';
import { RepairSchedulesModule } from './repair-schedules/repair-schedules.module';
import { FurnitureSchedulesModule } from './furniture-schedules/furniture-schedules.module';
import { OdpzhSchedulesModule } from './odpzh-schedules/odpzh-schedules.module';
import { JointObjectsModule } from './joint-objects/joint-objects.module';
import { AdminAuthSettingsModule } from './auth-settings/admin-auth-settings.module';
import { AdminBackupModule } from './backup/admin-backup.module';
import { AdminProjectStatsModule } from './project-stats/admin-project-stats.module';

@Module({
  imports: [
    AdminAccessModule,
    AdminPresenceModule,
    AdminDashboardModule,
    AdminAuthSettingsModule,
    AdminBackupModule,
    AdminProjectStatsModule,
    // CRM
    CustomersModule,
    CrmDirectionsModule,
    CrmImportModule,
    ContractDocumentPaymentLinksModule,
    InstallersModule,
    WaybillsModule,
    InstallationSchedulesModule,
    RepairSchedulesModule,
    OdpzhSchedulesModule,
    FurnitureSchedulesModule,
    JointObjectsModule,
    MeasurementsModule,
    MoneyMovementsModule,
    InstallerSettlementsModule,
    InstallerAdvanceSheetsModule,
    BankEntriesModule,
    CashBookModule,
    SalaryPayoutsModule,
    BankReconciliationModule,
    SalaryModule,
    OfficesModule,
    ComplexObjectsModule,
    TasksModule,
    // CMS
    PagesModule,
    BlogModule,
    KnowledgeModule,
    // Catalog
    ManufacturersModule,
    CoatingMaterialsModule,
    CanvasTypesModule,
    DoorThicknessesModule,
    WeatherstripsModule,
    ComponentCatalogModule,
    AttributesModule,
    SuppliersModule,
    AdminSuppliersModule,
    PartnersModule,
    AdminProductsModule,
    // Orders
    AdminOrdersModule,
    AdminReviewsModule,
    AdminNotificationsModule,
    AdminFormsModule,
    AdminLeadsModule,
    AdminQuizModule,
    PhotoModule,
    PromotionModule,
    WindowsModule,
    StretchCeilingsModule,
    BlindsModule,
    FurnitureModule,
    UserCabinetModule,
    AdminCatalogBlockModule,
    ServiceCatalogModule,
    ContractDocumentObjectsModule,
    ContractDocumentPackagesModule,
    RecruitmentModule,
    WorkDaysModule,
    // Analytics
    AnalyticsModule,
    MarketingModule,
    KanbanModule,
    MessengerModule,
    CalendarModule,
    RemoteHelpModule,
    MeetingsModule,
    AdminScreenshotsModule,
  ],
  exports: [
    AdminAccessModule,
    CustomersModule,
    CrmDirectionsModule,
    CrmImportModule,
    ContractDocumentPaymentLinksModule,
    InstallersModule,
    WaybillsModule,
    InstallationSchedulesModule,
    RepairSchedulesModule,
    OdpzhSchedulesModule,
    FurnitureSchedulesModule,
    JointObjectsModule,
    MeasurementsModule,
    OfficesModule,
    ComplexObjectsModule,
    TasksModule,
    PagesModule,
    BlogModule,
    KnowledgeModule,
    ManufacturersModule,
    CoatingMaterialsModule,
    CanvasTypesModule,
    DoorThicknessesModule,
    WeatherstripsModule,
    ComponentCatalogModule,
    AttributesModule,
    SuppliersModule,
    PartnersModule,
    AdminProductsModule,
    AdminOrdersModule,
    AdminReviewsModule,
    AdminNotificationsModule,
    AdminFormsModule,
    AdminLeadsModule,
    AdminQuizModule,
    PhotoModule,
    PromotionModule,
    UserCabinetModule,
    AdminCatalogBlockModule,
    ServiceCatalogModule,
    ContractDocumentObjectsModule,
    ContractDocumentPackagesModule,
    RecruitmentModule,
    WorkDaysModule,
    AnalyticsModule,
    MarketingModule,
    KanbanModule,
    MessengerModule,
    CalendarModule,
  ],
})
export class AdminModule {}
