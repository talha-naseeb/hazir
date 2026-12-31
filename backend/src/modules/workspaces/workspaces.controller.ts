import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  forwardRef,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { CurrentUser, AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { parseListQueryOptions } from '../../common/utils/pagination.util';
import { PlatformAdminGuard } from '../../common/guards/platform-admin.guard';
import { AuthService } from '../auth/auth.service';
import { WorkspacesService } from './workspaces.service';
import {
  AcceptInviteDto,
  CompleteInviteDto,
  ConvertToBusinessDto,
  CreateDepartmentDto,
  CreateInviteDto,
  CreateWorkspaceDto,
  UpdateDepartmentDto,
  UpdateMemberDto,
  UpdateWorkspaceDto,
  UpdateWorkspaceLogoDto,
  UpsertSsoConnectionDto,
  UpsertSsoGroupMappingsDto,
  VerifyInviteTempPasswordDto,
} from './dto/workspaces.dto';

@ApiTags('Workspaces & Multi-Tenancy')
@ApiBearerAuth()
@Controller('workspaces')
export class WorkspacesController {
  constructor(
    private readonly workspacesService: WorkspacesService,
    @Inject(forwardRef(() => AuthService))
    private readonly authService: AuthService,
  ) {}

  private requireActiveWorkspaceId(user: AuthenticatedUser): string {
    if (!user.workspaceId) {
      throw new BadRequestException(
        'No active workspace in session. Select or switch to a workspace first.',
      );
    }
    return user.workspaceId;
  }

  @Get()
  @ApiOperation({ summary: 'List all workspaces the authenticated user belongs to' })
  listMyWorkspaces(@CurrentUser() user: AuthenticatedUser) {
    return this.workspacesService.listUserWorkspaces(user.id);
  }

  @Post()
  @UseGuards(PlatformAdminGuard)
  @ApiOperation({
    summary:
      'Create a new PERSONAL or BUSINESS workspace. With ownerEmail on a BUSINESS create, the workspace is onboarded to that client admin instead (operator gets no membership)',
  })
  createWorkspace(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateWorkspaceDto) {
    return this.workspacesService.createWorkspace(user.id, dto);
  }

  @Post(':id/switch')
  @ApiOperation({ summary: 'Switch active workspace and issue fresh workspace-scoped JWTs' })
  switchWorkspace(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') workspaceId: string,
    @Req() req: Request,
  ) {
    return this.authService.switchWorkspace(user.id, user.sessionId!, workspaceId, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Post(':id/convert-business')
  @ApiOperation({ summary: 'Upgrade a PERSONAL workspace to a BUSINESS workspace in place' })
  convertToBusiness(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') workspaceId: string,
    @Body() dto: ConvertToBusinessDto,
  ) {
    return this.workspacesService.convertPersonalToBusiness(workspaceId, user.id, dto);
  }

  @Get('current')
  @ApiOperation({ summary: 'Get active workspace details, entitlements, and seat meter' })
  getCurrent(@CurrentUser() user: AuthenticatedUser) {
    return this.workspacesService.getCurrentWorkspaceContext(
      this.requireActiveWorkspaceId(user),
      user.id,
    );
  }

  @Patch('current')
  @ApiOperation({ summary: 'Update active workspace settings, approval policy, logo, or plan' })
  updateCurrent(@CurrentUser() user: AuthenticatedUser, @Body() dto: UpdateWorkspaceDto) {
    return this.workspacesService.updateCurrentWorkspace(
      this.requireActiveWorkspaceId(user),
      user.id,
      dto,
    );
  }

  @Patch('current/logo')
  @ApiOperation({ summary: 'Upload or remove the company logo for the active workspace' })
  updateCurrentLogo(@CurrentUser() user: AuthenticatedUser, @Body() dto: UpdateWorkspaceLogoDto) {
    return this.workspacesService.updateCurrentWorkspace(
      this.requireActiveWorkspaceId(user),
      user.id,
      { logoUrl: dto.logoUrl },
    );
  }

  @Get('current/departments')
  @ApiOperation({ summary: 'List active departments in the current workspace with member counts' })
  listDepartments(@CurrentUser() user: AuthenticatedUser) {
    return this.workspacesService.listDepartments(this.requireActiveWorkspaceId(user), user.id);
  }

  @Post('current/departments')
  @ApiOperation({ summary: 'Create a new department in the active workspace (Owner / HR Admin)' })
  createDepartment(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateDepartmentDto) {
    return this.workspacesService.createDepartment(
      this.requireActiveWorkspaceId(user),
      user.id,
      dto,
    );
  }

  @Patch('current/departments/:departmentId')
  @ApiOperation({ summary: 'Update a department name, Arabic name, or code' })
  updateDepartment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('departmentId') departmentId: string,
    @Body() dto: UpdateDepartmentDto,
  ) {
    return this.workspacesService.updateDepartment(
      this.requireActiveWorkspaceId(user),
      departmentId,
      user.id,
      dto,
    );
  }

  @Delete('current/departments/:departmentId')
  @ApiOperation({ summary: 'Archive/remove a department from the active workspace' })
  deleteDepartment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('departmentId') departmentId: string,
  ) {
    return this.workspacesService.deleteDepartment(
      this.requireActiveWorkspaceId(user),
      departmentId,
      user.id,
    );
  }

  @Get('current/members')
  @ApiOperation({ summary: 'List members in the active workspace (tenant-isolated)' })
  listMembers(
    @CurrentUser() user: AuthenticatedUser,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    return this.workspacesService.listMembers(
      this.requireActiveWorkspaceId(user),
      user.id,
      parseListQueryOptions({ limit, offset }),
    );
  }

  @Patch('current/members/:membershipId')
  @ApiOperation({ summary: 'Update a workspace member role, status, or reporting line' })
  updateMember(
    @CurrentUser() user: AuthenticatedUser,
    @Param('membershipId') membershipId: string,
    @Body() dto: UpdateMemberDto,
  ) {
    return this.workspacesService.updateMember(
      this.requireActiveWorkspaceId(user),
      membershipId,
      user.id,
      dto,
    );
  }

  @Post('current/invites')
  @ApiOperation({ summary: 'Invite a teammate to the active Business workspace (seat-checked)' })
  createInvite(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateInviteDto) {
    return this.workspacesService.createInvite(
      this.requireActiveWorkspaceId(user),
      user.id,
      dto,
    );
  }

  @Get('current/invites')
  @ApiOperation({ summary: 'List invitations in the active workspace' })
  listInvites(@CurrentUser() user: AuthenticatedUser) {
    return this.workspacesService.listInvites(this.requireActiveWorkspaceId(user), user.id);
  }

  @Delete('current/invites/:inviteId')
  @ApiOperation({ summary: 'Revoke a pending workspace invitation' })
  revokeInvite(@CurrentUser() user: AuthenticatedUser, @Param('inviteId') inviteId: string) {
    return this.workspacesService.revokeInvite(
      this.requireActiveWorkspaceId(user),
      inviteId,
      user.id,
    );
  }

  @Post('current/invites/:inviteId/resend')
  @ApiOperation({
    summary:
      'Rotate token & temporary password and re-send a pending or expired invitation email (blocked for active members)',
  })
  resendInvite(@CurrentUser() user: AuthenticatedUser, @Param('inviteId') inviteId: string) {
    return this.workspacesService.resendInvite(
      this.requireActiveWorkspaceId(user),
      inviteId,
      user.id,
    );
  }

  @Public()
  @Get('invites/preview/:token')
  @ApiOperation({ summary: 'Publicly preview an invitation token for employee onboarding' })
  previewInvite(@Param('token') token: string) {
    return this.workspacesService.previewInvite(token);
  }

  @Public()
  @Post('invites/verify-temp-password')
  @ApiOperation({
    summary:
      'Public step 1 of employee activation: verify the temporary password sent in the invite email',
  })
  verifyInviteTempPassword(@Body() dto: VerifyInviteTempPasswordDto) {
    return this.workspacesService.verifyInviteTempPassword(dto);
  }

  @Public()
  @Post('invites/complete')
  @ApiOperation({
    summary:
      'Public step 2 of employee activation: save new password and create User + Membership in one transaction',
  })
  completeInvite(@Body() dto: CompleteInviteDto) {
    return this.workspacesService.completeInvite(dto);
  }

  @Post('invites/accept')
  @ApiOperation({ summary: 'Accept a workspace invitation using its token (authenticated user)' })
  acceptInvite(@CurrentUser() user: AuthenticatedUser, @Body() dto: AcceptInviteDto) {
    return this.workspacesService.acceptInvite(user.id, user.email, dto.token);
  }

  @Get('current/sso')
  @UseGuards(PlatformAdminGuard)
  @ApiOperation({ summary: 'Get active workspace SSO configuration and group mappings' })
  getSso(@CurrentUser() user: AuthenticatedUser) {
    return this.workspacesService.getSsoConfig(this.requireActiveWorkspaceId(user), user.id);
  }

  @Put('current/sso')
  @UseGuards(PlatformAdminGuard)
  @ApiOperation({ summary: 'Configure Google or Microsoft SSO for the active workspace' })
  upsertSso(@CurrentUser() user: AuthenticatedUser, @Body() dto: UpsertSsoConnectionDto) {
    return this.workspacesService.upsertSsoConfig(
      this.requireActiveWorkspaceId(user),
      user.id,
      dto,
    );
  }

  @Put('current/sso/group-mappings')
  @UseGuards(PlatformAdminGuard)
  @ApiOperation({ summary: 'Configure SSO provider group to workspace role mappings' })
  upsertSsoGroupMappings(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpsertSsoGroupMappingsDto,
  ) {
    return this.workspacesService.upsertGroupMappings(
      this.requireActiveWorkspaceId(user),
      user.id,
      dto,
    );
  }

}
