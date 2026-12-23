import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { Request } from 'express';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { ADMIN_ROLES } from '../../common/config/admin-roles.config';
import { RequestWithUser } from '../../common/types/request-with-user.types';
import { CreateWorkDayHolidayDto } from '../../work-schedule/dto/work-day-holiday.dto';
import {
  CloseForgottenWorkDayDto,
  CreateWorkDayExcuseDto,
  CreateWorkDayLeaveDto,
  CreateWorkDayRequestDto,
  ReviewWorkDayRequestDto,
  StartAbsenceDto,
  StartWorkDayDto,
  UpdateOfficeWorkScheduleDto,
  UpdateUserWorkScheduleDto,
  UpdateWorkDaySettingsDto,
} from './dto/work-day.dto';
import { WorkDayExcusesService } from './work-day-excuses.service';
import { WorkDayHolidaysService } from '../../work-schedule/work-day-holidays.service';
import { WorkDayLeavesService } from './work-day-leaves.service';
import { WorkDayOfficesService } from './work-day-offices.service';
import { WorkDayRequestsService } from './work-day-requests.service';
import { WorkDayUsersService } from './work-day-users.service';
import { WorkDaysService } from './work-days.service';

function extractMeta(req: Request) {
  return {
    userAgent: req.headers['user-agent'],
    forwardedFor: req.headers['x-forwarded-for'],
    realIp: req.headers['x-real-ip'] as string | undefined,
    remoteAddress: req.socket?.remoteAddress,
  };
}

@Controller('admin/work-days')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(...ADMIN_ROLES)
export class WorkDaysController {
  constructor(
    private readonly workDaysService: WorkDaysService,
    private readonly workDayRequests: WorkDayRequestsService,
    private readonly workDayOffices: WorkDayOfficesService,
    private readonly workDayLeaves: WorkDayLeavesService,
    private readonly workDayExcuses: WorkDayExcusesService,
    private readonly workDayHolidays: WorkDayHolidaysService,
    private readonly workDayUsers: WorkDayUsersService,
  ) {}

  @Get('settings')
  @Roles(UserRole.SUPER_ADMIN)
  getSettings() {
    return this.workDaysService.getSettings();
  }

  @Patch('settings')
  @Roles(UserRole.SUPER_ADMIN)
  updateSettings(@Body() dto: UpdateWorkDaySettingsDto) {
    return this.workDaysService.updateSettings(dto);
  }

  @Get('offices')
  @Roles(UserRole.SUPER_ADMIN)
  listOffices() {
    return this.workDayOffices.listOfficesWithSchedule();
  }

  @Patch('offices/:officeId')
  @Roles(UserRole.SUPER_ADMIN)
  updateOffice(@Param('officeId') officeId: string, @Body() dto: UpdateOfficeWorkScheduleDto) {
    return this.workDayOffices.updateOfficeWorkSchedule(officeId, dto);
  }

  @Get('users')
  @Roles(UserRole.SUPER_ADMIN)
  listUsers() {
    return this.workDayUsers.listTrackedUsers();
  }

  @Patch('users/:userId')
  @Roles(UserRole.SUPER_ADMIN)
  updateUser(
    @Req() req: RequestWithUser,
    @Param('userId') userId: string,
    @Body() dto: UpdateUserWorkScheduleDto,
  ) {
    return this.workDayUsers.updateUserWorkSchedule(userId, dto, req.user.id);
  }

  @Get('my/offices')
  listMyOffices() {
    return this.workDayOffices.listMyOffices();
  }

  @Get('my/status')
  getMyStatus(@Req() req: RequestWithUser) {
    return this.workDaysService.getMyStatus(req.user.id, req.user.role as UserRole);
  }

  @Post('my/start')
  startWorkDay(@Req() req: RequestWithUser, @Body() dto: StartWorkDayDto) {
    return this.workDaysService.startWorkDay(
      req.user.id,
      req.user.role as UserRole,
      dto,
      extractMeta(req),
    );
  }

  @Post('my/end')
  endWorkDay(@Req() req: RequestWithUser) {
    return this.workDaysService.endWorkDay(
      req.user.id,
      req.user.role as UserRole,
      extractMeta(req),
    );
  }

  @Post('my/absence/start')
  startAbsence(@Req() req: RequestWithUser, @Body() dto: StartAbsenceDto) {
    return this.workDaysService.startAbsence(req.user.id, dto);
  }

  @Post('my/absence/end')
  endAbsence(@Req() req: RequestWithUser) {
    return this.workDaysService.endAbsence(req.user.id);
  }

  @Post('my/close-forgotten')
  closeForgotten(@Req() req: RequestWithUser, @Body() dto: CloseForgottenWorkDayDto) {
    return this.workDaysService.closeForgottenWorkDay(req.user.id, dto);
  }

  @Get('my/client-ip')
  getMyClientIp(@Req() req: Request) {
    return this.workDaysService.getClientIpInfo(extractMeta(req));
  }

  @Get('my/history')
  listMyHistory(
    @Req() req: RequestWithUser,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
  ) {
    return this.workDaysService.listMyWorkDays(req.user.id, { dateFrom, dateTo });
  }

  @Post('my/requests')
  async createMyRequest(@Req() req: RequestWithUser, @Body() dto: CreateWorkDayRequestDto) {
    const row = await this.workDayRequests.createMyRequest(req.user.id, dto);
    return this.workDayRequests.mapRequest(row);
  }

  @Get('my/requests')
  async listMyRequests(
    @Req() req: RequestWithUser,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('status') status?: string,
  ) {
    const rows = await this.workDayRequests.listMyRequests(req.user.id, {
      dateFrom,
      dateTo,
      status,
    });
    return rows.map((row) => this.workDayRequests.mapRequest(row));
  }

  @Post('my/requests/:id/cancel')
  async cancelMyRequest(@Req() req: RequestWithUser, @Param('id') id: string) {
    const row = await this.workDayRequests.cancelMyRequest(req.user.id, id);
    return this.workDayRequests.mapRequest(row);
  }

  @Get('requests')
  @Roles(UserRole.SUPER_ADMIN)
  async listRequests(@Query('status') status?: string) {
    const rows = await this.workDayRequests.listRequests({ status });
    return rows.map((row) => this.workDayRequests.mapRequest(row));
  }

  @Post('requests/:id/approve')
  @Roles(UserRole.SUPER_ADMIN)
  async approveRequest(
    @Req() req: RequestWithUser,
    @Param('id') id: string,
    @Body() dto: ReviewWorkDayRequestDto,
  ) {
    const row = await this.workDayRequests.approveRequest(id, req.user.id, dto);
    return this.workDayRequests.mapRequest(row);
  }

  @Post('requests/:id/reject')
  @Roles(UserRole.SUPER_ADMIN)
  async rejectRequest(
    @Req() req: RequestWithUser,
    @Param('id') id: string,
    @Body() dto: ReviewWorkDayRequestDto,
  ) {
    const row = await this.workDayRequests.rejectRequest(id, req.user.id, dto);
    return this.workDayRequests.mapRequest(row);
  }

  @Get('leaves')
  @Roles(UserRole.SUPER_ADMIN)
  async listLeaves(
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('userId') userId?: string,
    @Query('officeId') officeId?: string,
  ) {
    const rows = await this.workDayLeaves.listLeaves({ dateFrom, dateTo, userId, officeId });
    return rows.map((row) => this.workDayLeaves.mapLeave(row));
  }

  @Post('leaves')
  @Roles(UserRole.SUPER_ADMIN)
  async createLeave(@Req() req: RequestWithUser, @Body() dto: CreateWorkDayLeaveDto) {
    const row = await this.workDayLeaves.createLeave(req.user.id, dto);
    return this.workDayLeaves.mapLeave(row);
  }

  @Delete('leaves/:id')
  @Roles(UserRole.SUPER_ADMIN)
  deleteLeave(@Param('id') id: string) {
    return this.workDayLeaves.deleteLeave(id);
  }

  @Get('excuses')
  @Roles(UserRole.SUPER_ADMIN)
  async listExcuses(
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('userId') userId?: string,
    @Query('officeId') officeId?: string,
  ) {
    const rows = await this.workDayExcuses.listExcuses({ dateFrom, dateTo, userId, officeId });
    return rows.map((row) => this.workDayExcuses.mapExcuse(row));
  }

  @Post('excuses')
  @Roles(UserRole.SUPER_ADMIN)
  async createExcuse(@Req() req: RequestWithUser, @Body() dto: CreateWorkDayExcuseDto) {
    const rows = await this.workDayExcuses.createExcuse(req.user.id, dto);
    return rows.map((row) => this.workDayExcuses.mapExcuse(row));
  }

  @Delete('excuses/:id')
  @Roles(UserRole.SUPER_ADMIN)
  deleteExcuse(@Param('id') id: string) {
    return this.workDayExcuses.deleteExcuse(id);
  }

  @Get('holidays')
  @Roles(UserRole.SUPER_ADMIN)
  async listHolidays(@Query('dateFrom') dateFrom?: string, @Query('dateTo') dateTo?: string) {
    return this.workDayHolidays.listHolidays({ dateFrom, dateTo });
  }

  @Post('holidays')
  @Roles(UserRole.SUPER_ADMIN)
  async createHoliday(@Req() req: RequestWithUser, @Body() dto: CreateWorkDayHolidayDto) {
    return this.workDayHolidays.createHoliday(req.user.id, dto);
  }

  @Delete('holidays/:id')
  @Roles(UserRole.SUPER_ADMIN)
  deleteHoliday(@Param('id') id: string) {
    return this.workDayHolidays.deleteHoliday(id);
  }

  @Get()
  list(
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('officeId') officeId?: string,
    @Query('userId') userId?: string,
  ) {
    return this.workDaysService.listWorkDays({ dateFrom, dateTo, officeId, userId });
  }

  @Delete(':id')
  @Roles(UserRole.SUPER_ADMIN)
  deleteWorkDay(@Param('id') id: string) {
    return this.workDaysService.deleteWorkDay(id);
  }
}
