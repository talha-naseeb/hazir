import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Building2,
  KeyRound,
  MailPlus,
  RefreshCw,
  Users,
} from 'lucide-react';
import {
  AdminWorkspaceSummary,
  storeAdminSession,
  UserSession,
} from '../api/adminSession';
import { ApiError, fetchAdminBranches } from '../api/client';
import type { AdminBranch } from '../data/mockAdminData';
import {
  convertPersonalWorkspaceToBusiness,
  createWorkspace,
  createWorkspaceDepartment,
  createWorkspaceInvite,
  deleteWorkspaceDepartment,
  fetchCurrentWorkspace,
  fetchMyWorkspaces,
  fetchWorkspaceDepartments,
  fetchWorkspaceInvites,
  fetchWorkspaceMembers,
  fetchWorkspaceSso,
  resendWorkspaceInvite,
  revokeWorkspaceInvite,
  switchAdminWorkspace,
  updateCurrentWorkspace,
  updateCurrentWorkspaceLogo,
  updateWorkspaceMember,
  upsertWorkspaceSso,
  upsertWorkspaceSsoGroupMappings,
  WorkspaceDepartmentRecord,
  WorkspaceInviteRecord,
  WorkspaceListItem,
  WorkspaceMemberRecord,
  WorkspaceMemberRole,
  WorkspaceSsoConfigResponse,
} from '../api/workspacesApi';
import { Avatar } from './ui/Avatar';
import { Badge } from './ui/Badge';
import { PillTabs, PillTabPanel } from './ui/PillTabs';
import { buildTabSearch, parseTabParam, seatUsagePercent } from '../utils/pillTabs';
import { PLAN_LABELS } from './workspaces/planLabels';
import { Button } from './ui/Button';
import { PageHeader } from './ui/PageHeader';
import { StateNotice } from './ui/StateNotice';
import { useToast } from './ui/ToastProvider';
import { evaluateCompanyProfileCompletion } from '../utils/companyProfile';
import { formatEnumLabel } from '../utils/format';
import { IssuedInviteInfo, WorkspaceInvitesPanel } from './workspaces/WorkspaceInvitesPanel';
import { MemberDraftMap, WorkspaceMembersPanel } from './workspaces/WorkspaceMembersPanel';
import { OverviewPartition, WorkspaceOverviewPanel } from './workspaces/WorkspaceOverviewPanel';
import { SsoGroupRow, WorkspaceSsoPanel } from './workspaces/WorkspaceSsoPanel';

interface WorkspacesViewProps {
  isArabic: boolean;
  session: UserSession;
  onSessionChanged: (nextSession: UserSession) => void;
}

type WorkspaceSubTab = 'overview' | 'members' | 'invites' | 'sso';

const WORKSPACE_TABS: readonly WorkspaceSubTab[] = [
  'overview',
  'members',
  'invites',
  'sso',
];

export const WorkspacesView: React.FC<WorkspacesViewProps> = ({
  isArabic,
  session,
  onSessionChanged,
}) => {
  const isPlatformAdmin = Boolean(session.user.isPlatformAdmin);
  const [subTab, setSubTab] = useState<WorkspaceSubTab>(() =>
    typeof window === 'undefined'
      ? 'overview'
      : parseTabParam(window.location.search, WORKSPACE_TABS, 'overview'),
  );
  const selectSubTab = useCallback((tab: WorkspaceSubTab) => {
    setSubTab(tab);
    if (typeof window !== 'undefined') {
      const next = `${window.location.pathname}${buildTabSearch(
        window.location.search,
        tab,
      )}`;
      if (`${window.location.pathname}${window.location.search}` !== next) {
        window.history.pushState({ tab: 'workspaces', workspaceTab: tab }, '', next);
      }
    }
  }, []);
  useEffect(() => {
    const onPopState = () =>
      setSubTab(parseTabParam(window.location.search, WORKSPACE_TABS, 'overview'));
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
  const [overviewPartition, setOverviewPartition] = useState<OverviewPartition>(
    isPlatformAdmin ? 'switcher' : 'settings',
  );
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [loadError, setLoadError] = useState<{ text: string } | null>(null);
  const toast = useToast();
  // Action outcomes float as toasts; only the loader failure stays inline in the
  // section it affects.
  const notifyAction = useCallback(
    (next: { type: 'ok' | 'err'; text: string } | null) => {
      if (next) toast.notify(next.text, next.type === 'ok' ? 'success' : 'error');
    },
    [toast],
  );

  const [workspaces, setWorkspaces] = useState<WorkspaceListItem[]>([]);
  const [current, setCurrent] = useState<WorkspaceListItem | null>(null);
  const [members, setMembers] = useState<WorkspaceMemberRecord[]>([]);
  const [invites, setInvites] = useState<WorkspaceInviteRecord[]>([]);
  const [branches, setBranches] = useState<AdminBranch[]>([]);
  const [departments, setDepartments] = useState<WorkspaceDepartmentRecord[]>([]);
  const [ssoConfig, setSsoConfig] = useState<WorkspaceSsoConfigResponse | null>(null);

  // Settings form
  const [wsName, setWsName] = useState('');
  const [wsNameAr, setWsNameAr] = useState('');
  const [wsCountry, setWsCountry] = useState('SA');
  const [wsTimezone, setWsTimezone] = useState('Asia/Riyadh');
  const [wsCurrency, setWsCurrency] = useState('SAR');
  const [wsIndustry, setWsIndustry] = useState('');
  const [wsCrNumber, setWsCrNumber] = useState('');
  const [wsVatNumber, setWsVatNumber] = useState('');
  const [wsContactEmail, setWsContactEmail] = useState('');
  const [wsPhone, setWsPhone] = useState('');
  const [wsWebsite, setWsWebsite] = useState('');
  const [wsAddress, setWsAddress] = useState('');
  const [wsPolicy, setWsPolicy] =
    useState<NonNullable<AdminWorkspaceSummary['leaveApprovalPolicy']>>('MANAGER_THEN_HR');
  const [wsPlan, setWsPlan] = useState<AdminWorkspaceSummary['planCode']>('ENTERPRISE');
  const [wsSeats, setWsSeats] = useState('250');

  // Create workspace form
  const [newWsType, setNewWsType] = useState<'BUSINESS' | 'PERSONAL'>('BUSINESS');
  const [newWsName, setNewWsName] = useState('');
  const [newWsPlan, setNewWsPlan] = useState<AdminWorkspaceSummary['planCode']>('BUSINESS_STARTER');

  // Invite form
  const [inviteFirstName, setInviteFirstName] = useState('');
  const [inviteLastName, setInviteLastName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [invitePhone, setInvitePhone] = useState('');
  const [inviteEmployeeId, setInviteEmployeeId] = useState('');
  const [inviteRole, setInviteRole] = useState<WorkspaceMemberRole>('EMPLOYEE');
  const [inviteTitle, setInviteTitle] = useState('');
  const [inviteDept, setInviteDept] = useState('');
  const [inviteBranchId, setInviteBranchId] = useState('');
  const [inviteManagerId, setInviteManagerId] = useState('');
  const [inviteSendEmail, setInviteSendEmail] = useState(true);
  const [issuedInvite, setIssuedInvite] = useState<IssuedInviteInfo | null>(null);

  // Member edits map
  const [memberDrafts, setMemberDrafts] = useState<MemberDraftMap>({});

  // SSO form
  const [ssoProvider, setSsoProvider] = useState<'MICROSOFT' | 'GOOGLE'>('MICROSOFT');
  const [ssoDomain, setSsoDomain] = useState('');
  const [ssoTenantId, setSsoTenantId] = useState('');
  const [ssoClientId, setSsoClientId] = useState('');
  const [ssoClientSecret, setSsoClientSecret] = useState('');
  const [ssoEnforced, setSsoEnforced] = useState(false);
  const [ssoAutoProvision, setSsoAutoProvision] = useState(false);
  const [ssoAllowHrMapping, setSsoAllowHrMapping] = useState(false);
  const [ssoDefaultRole, setSsoDefaultRole] = useState<WorkspaceMemberRole>('EMPLOYEE');
  const [ssoStatus, setSsoStatus] = useState<'NOT_CONFIGURED' | 'DRAFT' | 'VERIFIED' | 'ERROR'>(
    'DRAFT',
  );
  const [groupRows, setGroupRows] = useState<SsoGroupRow[]>([]);

  const [switchedSession, setSwitchedSession] = useState<UserSession | null>(null);
  const activeSession = switchedSession ?? session;
  const currentRole =
    current?.membership?.role ?? activeSession.membership?.role ?? 'HR_ADMIN';
  const isOwner = currentRole === 'OWNER';
  const canManageAdmin = currentRole === 'OWNER' || currentRole === 'HR_ADMIN';
  const loadSeqRef = useRef(0);
  const prevWorkspaceIdRef = useRef<string | null>(null);

  useEffect(() => {
    setSwitchedSession(null);
  }, [session]);

  const resetSsoForm = useCallback(() => {
    setSsoProvider('MICROSOFT');
    setSsoDomain('');
    setSsoTenantId('');
    setSsoClientId('');
    setSsoClientSecret('');
    setSsoEnforced(false);
    setSsoAutoProvision(false);
    setSsoAllowHrMapping(false);
    setSsoDefaultRole('EMPLOYEE');
    setSsoStatus('DRAFT');
    setGroupRows([]);
  }, []);

  const resetTenantDrafts = useCallback(() => {
    resetSsoForm();
    setIssuedInvite(null);
    setInviteFirstName('');
    setInviteLastName('');
    setInviteEmail('');
    setInvitePhone('');
    setInviteEmployeeId('');
    setInviteTitle('');
    setInviteDept('');
    setInviteBranchId('');
    setInviteManagerId('');
    setInviteRole('EMPLOYEE');
    setInviteSendEmail(true);
  }, [resetSsoForm]);

  const resetWorkspaceViewState = useCallback(() => {
    setCurrent(null);
    setMembers([]);
    setMemberDrafts({});
    setSsoConfig(null);
    setInvites([]);
    setWsName('');
    setWsNameAr('');
    setWsCountry('SA');
    setWsTimezone('Asia/Riyadh');
    setWsCurrency('SAR');
    setWsIndustry('');
    setWsCrNumber('');
    setWsVatNumber('');
    setWsContactEmail('');
    setWsPhone('');
    setWsWebsite('');
    setWsAddress('');
    setDepartments([]);
    setWsPolicy('MANAGER_THEN_HR');
    setWsPlan('ENTERPRISE');
    setWsSeats('250');
    resetTenantDrafts();
  }, [resetTenantDrafts]);

  const loadAll = useCallback(async () => {
    const seq = ++loadSeqRef.current;
    setLoading(true);
    try {
      const [wsList, cur] = await Promise.all([fetchMyWorkspaces(), fetchCurrentWorkspace()]);
      if (loadSeqRef.current !== seq) return;
      if (prevWorkspaceIdRef.current !== null && prevWorkspaceIdRef.current !== cur.workspace.id) {
        setMembers([]);
        setMemberDrafts({});
        setInvites([]);
        setSsoConfig(null);
        resetTenantDrafts();
      }
      prevWorkspaceIdRef.current = cur.workspace.id;
      setWorkspaces(wsList);
      setCurrent(cur);
      setWsName(cur.workspace.name || '');
      setWsNameAr(cur.workspace.nameAr || '');
      setWsCountry(cur.workspace.country || 'SA');
      setWsTimezone(cur.workspace.timezone || 'Asia/Riyadh');
      setWsCurrency(cur.workspace.currency || 'SAR');
      setWsIndustry(cur.workspace.industry || '');
      setWsCrNumber(cur.workspace.crNumber || '');
      setWsVatNumber(cur.workspace.vatNumber || '');
      setWsContactEmail(cur.workspace.contactEmail || '');
      setWsPhone(cur.workspace.phone || '');
      setWsWebsite(cur.workspace.website || '');
      setWsAddress(cur.workspace.address || '');
      setWsPolicy(cur.workspace.leaveApprovalPolicy || 'MANAGER_THEN_HR');
      setWsPlan(cur.workspace.planCode);
      setWsSeats(String(cur.seats?.seatsPurchased ?? cur.entitlements.maxSeats));

      const memList = await fetchWorkspaceMembers();
      if (loadSeqRef.current !== seq) return;
      setMembers(memList);
      const deptList = await Promise.resolve()
        .then(() => fetchWorkspaceDepartments())
        .catch(() => [] as WorkspaceDepartmentRecord[]);
      if (loadSeqRef.current !== seq) return;
      setDepartments(Array.isArray(deptList) ? deptList : []);
      const drafts: MemberDraftMap = {};
      for (const m of memList) {
        drafts[m.id] = {
          role: m.role,
          status: m.status,
          reportsToMembershipId: m.reportsToMembershipId || '',
        };
      }
      setMemberDrafts(drafts);

      if (cur.membership.role === 'OWNER' || cur.membership.role === 'HR_ADMIN') {
        const [invList, branchList, ssoRes] = await Promise.all([
          fetchWorkspaceInvites().catch(() => [] as WorkspaceInviteRecord[]),
          fetchAdminBranches().catch(() => [] as AdminBranch[]),
          isPlatformAdmin ? fetchWorkspaceSso().catch(() => null) : Promise.resolve(null),
        ]);
        if (loadSeqRef.current !== seq) return;
        setInvites(invList);
        setBranches(branchList);
        setSsoConfig(ssoRes);
        if (ssoRes) {
          setSsoProvider(ssoRes.connection.provider);
          setSsoDomain(ssoRes.connection.domain || '');
          setSsoTenantId(ssoRes.connection.tenantId || '');
          setSsoClientId(ssoRes.connection.clientId || '');
          setSsoClientSecret('');
          setSsoEnforced(ssoRes.connection.enforced);
          setSsoAutoProvision(ssoRes.connection.autoProvision);
          setSsoAllowHrMapping(ssoRes.connection.allowHrGroupMapping);
          setSsoDefaultRole(ssoRes.connection.defaultRole);
          setSsoStatus(ssoRes.connection.status);
          setGroupRows(
            ssoRes.groupMappings.map((g) => ({
              providerGroupId: g.providerGroupId,
              providerGroupName: g.providerGroupName,
              role: g.role,
            })),
          );
        } else {
          resetSsoForm();
        }
      } else {
        setInvites([]);
        setSsoConfig(null);
        resetSsoForm();
      }
    } catch (error) {
      if (loadSeqRef.current !== seq) return;
      setLoadError({
        text: error instanceof ApiError ? error.message : 'Unable to load workspace details.',
      });
    } finally {
      if (loadSeqRef.current === seq) {
        setLoading(false);
      }
    }
  }, [isPlatformAdmin, resetSsoForm, resetTenantDrafts]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!isPlatformAdmin) {
      setOverviewPartition('settings');
      setSubTab((prev) => (prev === 'sso' ? 'overview' : prev));
    }
  }, [isPlatformAdmin]);

  const handleSwitch = async (workspaceId: string) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const nextSession = await switchAdminWorkspace(workspaceId);
      onSessionChanged(nextSession);
      setSwitchedSession(nextSession);
      resetWorkspaceViewState();
      prevWorkspaceIdRef.current = nextSession.workspace?.id ?? null;
      notifyAction({
        type: 'ok',
        text: isArabic
          ? `تم التبديل إلى ${nextSession.workspace?.name ?? ''}`
          : `Switched active workspace to ${nextSession.workspace?.name ?? workspaceId}.`,
      });
      await loadAll();
    } catch (error) {
      notifyAction({
        type: 'err',
        text: error instanceof ApiError ? error.message : 'Unable to switch workspace.',
      });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const handleCreateWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busyRef.current) return;
    if (newWsName.trim().length < 2) {
      notifyAction({
        type: 'err',
        text: isArabic
          ? 'اسم مساحة العمل مطلوب (حرفان على الأقل).'
          : 'Workspace name must be at least 2 characters.',
      });
      return;
    }
    busyRef.current = true;
    setBusy(true);
    try {
      const created = await createWorkspace({
        type: newWsType,
        name: newWsName.trim(),
        planCode:
          newWsType === 'PERSONAL'
            ? 'INDIVIDUAL_FREE'
            : newWsPlan.startsWith('INDIVIDUAL')
              ? 'BUSINESS_STARTER'
              : newWsPlan,
      });
      setNewWsName('');
      const nextSession = await switchAdminWorkspace(created.workspace.id);
      onSessionChanged(nextSession);
      setSwitchedSession(nextSession);
      resetWorkspaceViewState();
      prevWorkspaceIdRef.current = nextSession.workspace?.id ?? null;
      notifyAction({
        type: 'ok',
        text: isArabic
          ? `تم إنشاء "${created.workspace.name}" والتبديل إليه.`
          : `Created "${created.workspace.name}" and switched into it.`,
      });
      await loadAll();
    } catch (error) {
      notifyAction({
        type: 'err',
        text: error instanceof ApiError ? error.message : 'Failed to create workspace.',
      });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const handleUpdateLogo = async (logoUrl: string | null) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await updateCurrentWorkspaceLogo(logoUrl);
      if (activeSession.workspace) {
        const nextSession: UserSession = {
          ...activeSession,
          workspace: {
            ...activeSession.workspace,
            logoUrl,
          },
        };
        storeAdminSession(nextSession);
        onSessionChanged(nextSession);
        setSwitchedSession(nextSession);
      }
      notifyAction({
        type: 'ok',
        text: logoUrl
          ? isArabic
            ? 'تم تحديث شعار الشركة.'
            : 'Company logo updated.'
          : isArabic
            ? 'تمت إزالة شعار الشركة.'
            : 'Company logo removed.',
      });
      await loadAll();
    } catch (error) {
      notifyAction({
        type: 'err',
        text: error instanceof ApiError ? error.message : 'Unable to update company logo.',
      });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await updateCurrentWorkspace({
        name: wsName.trim(),
        nameAr: wsNameAr.trim() || undefined,
        country: wsCountry.trim(),
        timezone: wsTimezone.trim(),
        currency: wsCurrency.trim(),
        industry: wsIndustry.trim(),
        crNumber: wsCrNumber.trim(),
        vatNumber: wsVatNumber.trim(),
        contactEmail: wsContactEmail.trim(),
        phone: wsPhone.trim(),
        website: wsWebsite.trim(),
        address: wsAddress.trim(),
        leaveApprovalPolicy: wsPolicy,
        ...(isPlatformAdmin && isOwner
          ? { planCode: wsPlan, seatsPurchased: Number(wsSeats) || undefined }
          : {}),
      });
      const wasComplete = evaluateCompanyProfileCompletion(activeSession.workspace).isComplete;
      const nextWorkspace = activeSession.workspace
        ? {
            ...activeSession.workspace,
            name: wsName.trim(),
            nameAr: wsNameAr.trim() || null,
            country: wsCountry.trim(),
            timezone: wsTimezone.trim(),
            currency: wsCurrency.trim(),
            industry: wsIndustry.trim() || null,
            crNumber: wsCrNumber.trim() || null,
            vatNumber: wsVatNumber.trim() || null,
            contactEmail: wsContactEmail.trim() || null,
            phone: wsPhone.trim() || null,
            website: wsWebsite.trim() || null,
            address: wsAddress.trim() || null,
            leaveApprovalPolicy: wsPolicy,
          }
        : undefined;
      if (nextWorkspace) {
        const nextSession: UserSession = {
          ...activeSession,
          workspace: nextWorkspace,
        };
        storeAdminSession(nextSession);
        onSessionChanged(nextSession);
        setSwitchedSession(nextSession);
      }
      const nowComplete = evaluateCompanyProfileCompletion(nextWorkspace).isComplete;
      notifyAction({
        type: 'ok',
        text:
          !wasComplete && nowComplete
            ? isArabic
              ? 'تم إكمال ملف شركتك بنجاح.'
              : 'Your profile has been completed.'
            : isArabic
              ? 'تم حفظ إعدادات مساحة العمل.'
              : 'Workspace settings updated.',
      });
      await loadAll();
    } catch (error) {
      notifyAction({
        type: 'err',
        text: error instanceof ApiError ? error.message : 'Unable to save workspace settings.',
      });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const handleCreateDepartment = async (payload: {
    name: string;
    nameAr?: string;
    code?: string;
  }) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const created = await createWorkspaceDepartment(payload);
      notifyAction({
        type: 'ok',
        text: isArabic
          ? `تم إنشاء قسم "${created.name}".`
          : `Department "${created.name}" created.`,
      });
      await loadAll();
    } catch (error) {
      notifyAction({
        type: 'err',
        text: error instanceof ApiError ? error.message : 'Unable to create department.',
      });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const handleDeleteDepartment = async (departmentId: string) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await deleteWorkspaceDepartment(departmentId);
      notifyAction({
        type: 'ok',
        text: isArabic ? 'تمت إزالة القسم.' : 'Department removed.',
      });
      await loadAll();
    } catch (error) {
      notifyAction({
        type: 'err',
        text: error instanceof ApiError ? error.message : 'Unable to remove department.',
      });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const handleConvertBusiness = async () => {
    if (!current || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await convertPersonalWorkspaceToBusiness(current.workspace.id, {
        name: wsName.trim() || `${current.workspace.name} Business`,
        planCode: 'BUSINESS_STARTER',
        seatsPurchased: 10,
      });
      notifyAction({
        type: 'ok',
        text: isArabic ? 'تمت الترقية إلى مساحة عمل للأعمال.' : 'Workspace converted to Business.',
      });
      await loadAll();
    } catch (error) {
      notifyAction({
        type: 'err',
        text: error instanceof ApiError ? error.message : 'Could not convert workspace.',
      });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const handleSaveMember = async (membershipId: string) => {
    const draft = memberDrafts[membershipId];
    if (!draft || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await updateWorkspaceMember(membershipId, {
        role: draft.role,
        status: draft.status,
        reportsToMembershipId: draft.reportsToMembershipId || null,
      });
      notifyAction({
        type: 'ok',
        text: isArabic ? 'تم تحديث بيانات العضو.' : 'Member updated.',
      });
      await loadAll();
    } catch (error) {
      notifyAction({
        type: 'err',
        text: error instanceof ApiError ? error.message : 'Unable to update member.',
      });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const handleSendInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setIssuedInvite(null);
    try {
      const matchedDept = departments.find(
        (d) => d.name.toLowerCase() === inviteDept.trim().toLowerCase(),
      );
      const res = await createWorkspaceInvite({
        firstName: inviteFirstName.trim() || undefined,
        lastName: inviteLastName.trim() || undefined,
        email: inviteEmail.trim(),
        phone: invitePhone.trim() || undefined,
        employeeId: inviteEmployeeId.trim() || undefined,
        role: inviteRole,
        jobTitle: inviteTitle.trim() || undefined,
        department: inviteDept.trim() || undefined,
        departmentId: matchedDept?.id,
        branchId: inviteBranchId || undefined,
        reportsToMembershipId: inviteManagerId || undefined,
        sendEmail: inviteSendEmail,
      });
      setIssuedInvite({
        inviteId: res.invite.id,
        email: res.invite.email,
        token: res.inviteToken,
        emailQueued: Boolean(res.emailQueued),
        temporaryPassword: res.temporaryPassword,
      });
      setInviteFirstName('');
      setInviteLastName('');
      setInviteEmail('');
      setInvitePhone('');
      setInviteEmployeeId('');
      setInviteTitle('');
      setInviteDept('');
      setInviteBranchId('');
      setInviteManagerId('');
      notifyAction({
        type: 'ok',
        text: res.emailQueued
          ? isArabic
            ? `تم إرسال بريد الدعوة إلى ${res.invite.email}.`
            : `Invitation email sent to ${res.invite.email}.`
          : isArabic
            ? `تم إنشاء دعوة لـ ${res.invite.email}.`
            : `Invitation created for ${res.invite.email}.`,
      });
      await loadAll();
    } catch (error) {
      const msg = error instanceof ApiError ? error.message : 'Failed to send invitation.';
      const alreadyExists =
        msg.toLowerCase().includes('already exists') ||
        msg.toLowerCase().includes('already a member');
      notifyAction({
        type: 'err',
        text: alreadyExists
          ? isArabic
            ? 'هذا المستخدم موجود بالفعل في نظامك. لم يتم إرسال بريد تفعيل جديد.'
            : 'This user already exists in your system. No duplicate activation email was sent.'
          : msg,
      });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const handleResendInvite = async (inviteId: string) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const res = await resendWorkspaceInvite(inviteId);
      setIssuedInvite({
        inviteId: res.invite.id,
        email: res.invite.email,
        token: res.inviteToken,
        emailQueued: Boolean(res.emailQueued),
        temporaryPassword: res.temporaryPassword,
      });
      notifyAction({
        type: 'ok',
        text: isArabic
          ? `تم إعادة إرسال الدعوة إلى ${res.invite.email}.`
          : `Fresh invitation email sent to ${res.invite.email}.`,
      });
      await loadAll();
    } catch (error) {
      const msg = error instanceof ApiError ? error.message : 'Failed to resend invitation.';
      notifyAction({
        type: 'err',
        text: msg,
      });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const handleRevokeInvite = async (inviteId: string) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await revokeWorkspaceInvite(inviteId);
      notifyAction({
        type: 'ok',
        text: isArabic ? 'تم إلغاء الدعوة.' : 'Invitation revoked.',
      });
      await loadAll();
    } catch (error) {
      notifyAction({
        type: 'err',
        text: error instanceof ApiError ? error.message : 'Failed to revoke invitation.',
      });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const handleSaveSso = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await upsertWorkspaceSso({
        provider: ssoProvider,
        domain: ssoDomain.trim() || undefined,
        tenantId: ssoTenantId.trim() || undefined,
        clientId: ssoClientId.trim() || undefined,
        ...(ssoClientSecret.trim() ? { clientSecret: ssoClientSecret.trim() } : {}),
        enforced: ssoEnforced,
        autoProvision: ssoAutoProvision,
        allowHrGroupMapping: ssoAllowHrMapping,
        defaultRole: ssoDefaultRole,
        status: ssoStatus,
      });
      await upsertWorkspaceSsoGroupMappings(
        groupRows.filter((r) => r.providerGroupId.trim() && r.providerGroupName.trim()),
      );
      setSsoClientSecret('');
      notifyAction({
        type: 'ok',
        text: isArabic
          ? 'تم حفظ إعدادات الدخول الموحد.'
          : 'SSO configuration and group mappings saved.',
      });
      await loadAll();
    } catch (error) {
      notifyAction({
        type: 'err',
        text: error instanceof ApiError ? error.message : 'Unable to save SSO settings.',
      });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const activeWorkspaceName =
    current?.workspace.name ?? activeSession.workspace?.name ?? (isArabic ? 'الشركة' : 'Company');
  const headerWorkspace = current?.workspace ?? activeSession.workspace ?? null;
  const seatPercent = current
    ? seatUsagePercent(current.seats.usedSeats, current.seats.seatsPurchased)
    : null;
  const pendingInvitesCount = invites.filter(
    (invite) =>
      !invite.acceptedAt &&
      !invite.revokedAt &&
      new Date(invite.expiresAt).getTime() > Date.now(),
  ).length;

  return (
    <div className="space-y-5">
      <PageHeader
        title={
          isPlatformAdmin
            ? isArabic
              ? 'مساحات العمل والدخول الموحد (SaaS)'
              : 'Workspaces, Seats & SSO'
            : isArabic
              ? 'الشركة والفريق'
              : 'Company & Team'
        }
        subtitle={
          isPlatformAdmin
            ? isArabic
              ? 'إدارة مساحات العمل متعددة المستأجرين، المقاعد، الدعوات، وسياسات الدخول الموحد.'
              : 'Manage multi-tenant workspaces, memberships, seat billing, invitations, and per-tenant SSO.'
            : isArabic
              ? 'إدارة إعدادات شركتك، الأعضاء والأدوار، وروابط دعوات الفريق.'
              : 'Manage your company settings, team members & roles, and shareable team invitation links.'
        }
        badge={
          <Badge tone={isPlatformAdmin ? 'brand' : 'info'}>
            {isPlatformAdmin
              ? isArabic
                ? 'مالك المنصة'
                : 'Platform Owner'
              : formatEnumLabel(currentRole, isArabic)}
          </Badge>
        }
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={() => void loadAll()}
            disabled={loading || busy}
          >
            <RefreshCw
              size={14}
              className={loading ? 'motion-safe:animate-spin' : ''}
              aria-hidden="true"
            />
            <span>{isArabic ? 'تحديث' : 'Refresh'}</span>
          </Button>
        }
      />

      {loadError && <StateNotice tone="error">{loadError.text}</StateNotice>}

      {/* Settings S-C premium company header: navy gradient, initials
          avatar (no logo field/handler exists yet), real plan/seats/
          role from the loaded workspace — nothing fabricated. The SSO
          pill only appears when a verified SSO config was loaded
          (platform-operator data); otherwise it is omitted. */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#144272] via-[#0B2545] to-[#041122] px-5 py-5 text-white shadow-card sm:px-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -end-16 -top-24 h-56 w-56 rounded-full bg-sky-400/20 blur-3xl"
        />
        <div className="relative flex flex-wrap items-center gap-4 sm:gap-5">
          {headerWorkspace?.logoUrl ? (
            <img
              src={headerWorkspace.logoUrl}
              alt={activeWorkspaceName}
              className="h-16 w-16 rounded-2xl object-cover bg-white/10 ring-2 ring-white/30"
            />
          ) : (
            <Avatar
              name={activeWorkspaceName}
              size="lg"
              className="h-16 w-16 rounded-2xl bg-white/10 text-xl text-white ring-2 ring-white/30 dark:text-white"
            />
          )}
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-xl font-bold sm:text-2xl">
              {headerWorkspace?.name ?? activeWorkspaceName}
            </h2>
            <p className="mt-0.5 truncate text-[13px] text-sky-100/85">
              {[
                headerWorkspace?.nameAr,
                headerWorkspace?.country,
                headerWorkspace?.timezone,
                headerWorkspace?.currency,
              ]
                .filter(Boolean)
                .join(' · ') || (isArabic ? 'جارٍ تحميل بيانات الشركة…' : 'Loading company details…')}
            </p>
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              {headerWorkspace && (
                <span className="inline-flex items-center whitespace-nowrap rounded-full bg-emerald-400/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-200">
                  {PLAN_LABELS[headerWorkspace.planCode] || headerWorkspace.planCode}
                </span>
              )}
              {current && (
                <span className="inline-flex items-center whitespace-nowrap rounded-full bg-sky-400/20 px-2.5 py-1 text-[11px] font-semibold text-sky-100 tabular-nums">
                  {current.seats.usedSeats} / {current.seats.seatsPurchased}{' '}
                  {isArabic ? 'مقاعد' : 'seats'}
                </span>
              )}
              <span className="inline-flex items-center whitespace-nowrap rounded-full bg-violet-400/20 px-2.5 py-1 text-[11px] font-semibold text-violet-100">
                {isPlatformAdmin
                  ? isArabic
                    ? 'مشغّل المنصة'
                    : 'Platform Owner'
                  : formatEnumLabel(currentRole, isArabic)}
                {headerWorkspace
                  ? ` · ${headerWorkspace.type === 'BUSINESS' ? (isArabic ? 'أعمال' : 'Business') : isArabic ? 'شخصي' : 'Personal'}`
                  : ''}
              </span>
              {ssoConfig?.connection.status === 'VERIFIED' && (
                <span className="inline-flex items-center whitespace-nowrap rounded-full bg-teal-400/20 px-2.5 py-1 text-[11px] font-semibold text-teal-100">
                  {isArabic ? 'الدخول الموحد متصل' : 'SSO Connected'}
                </span>
              )}
            </div>
          </div>
          {current && seatPercent !== null && (
            <div className="w-full min-w-[180px] sm:w-52">
              <div className="flex items-baseline justify-between gap-2 text-[11px] font-semibold text-sky-100/85">
                <span>{isArabic ? 'استخدام المقاعد' : 'Seat usage'}</span>
                <span className="tabular-nums">{Math.round(seatPercent)}%</span>
              </div>
              <div
                className="mt-1.5 h-2 overflow-hidden rounded-full bg-white/15"
                role="progressbar"
                aria-valuenow={Math.round(seatPercent)}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={isArabic ? 'استخدام المقاعد' : 'Seat usage'}
              >
                <div
                  className="h-full rounded-full bg-gradient-to-r from-sky-400 to-sky-300 transition-[width] duration-500 motion-reduce:transition-none"
                  style={{ width: `${seatPercent}%` }}
                />
              </div>
              <p className="mt-1.5 text-[11px] text-sky-100/75 tabular-nums">
                {isArabic
                  ? `${current.seats.remainingSeats} متبقية · ${current.seats.activeMembers} نشط · ${current.seats.pendingInvites} دعوات معلّقة`
                  : `${current.seats.remainingSeats} remaining · ${current.seats.activeMembers} active · ${current.seats.pendingInvites} pending invites`}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Company pill tabs (same P-B pattern): Company Settings,
          Members & Roles, Invitations, SSO & Group Mapping (SSO stays
          platform-operator-only, as before). Deep-linkable via ?tab=. */}
      <PillTabs
        sticky
        idPrefix="company"
        ariaLabel={isArabic ? 'أقسام الشركة والفريق' : 'Company and team sections'}
        isRtl={isArabic}
        value={subTab}
        onChange={selectSubTab}
        tabs={[
          {
            id: 'overview',
            label: isPlatformAdmin
              ? isArabic
                ? 'مساحات العمل والخطة'
                : 'Workspaces & Plan'
              : isArabic
                ? 'إعدادات الشركة'
                : 'Company Settings',
            icon: Building2,
          },
          {
            id: 'members',
            label: isArabic ? 'الأعضاء والأدوار' : 'Members & Roles',
            icon: Users,
            // Active members only: the badge previously counted every
            // account incl. suspended/stale, disagreeing with headcount.
            badge:
              members.filter((m) => m.status === 'ACTIVE').length > 0
                ? members.filter((m) => m.status === 'ACTIVE').length
                : undefined,
          },
          {
            id: 'invites',
            label: isPlatformAdmin
              ? isArabic
                ? 'الدعوات'
                : 'Invitations'
              : isArabic
                ? 'دعوات الفريق'
                : 'Team Invitations',
            icon: MailPlus,
            badge: pendingInvitesCount > 0 ? pendingInvitesCount : undefined,
          },
          ...(isPlatformAdmin
            ? [
                {
                  id: 'sso' as const,
                  label: isArabic ? 'الدخول الموحد (SSO)' : 'SSO & Group Mapping',
                  icon: KeyRound,
                },
              ]
            : []),
        ]}
      />

      {subTab === 'overview' && (
        <PillTabPanel idPrefix="company" tabId="overview">
        <WorkspaceOverviewPanel
          isArabic={isArabic}
          isPlatformAdmin={isPlatformAdmin}
          isOwner={isOwner}
          canManageAdmin={canManageAdmin}
          busy={busy}
          overviewPartition={overviewPartition}
          setOverviewPartition={setOverviewPartition}
          current={current}
          activeSession={activeSession}
          workspaces={workspaces}
          onSwitch={handleSwitch}
          onConvertBusiness={handleConvertBusiness}
          onSaveSettings={handleSaveSettings}
          onUpdateLogo={handleUpdateLogo}
          onCreateWorkspace={handleCreateWorkspace}
          wsName={wsName}
          setWsName={setWsName}
          wsNameAr={wsNameAr}
          setWsNameAr={setWsNameAr}
          wsCountry={wsCountry}
          setWsCountry={setWsCountry}
          wsTimezone={wsTimezone}
          setWsTimezone={setWsTimezone}
          wsCurrency={wsCurrency}
          setWsCurrency={setWsCurrency}
          wsIndustry={wsIndustry}
          setWsIndustry={setWsIndustry}
          wsCrNumber={wsCrNumber}
          setWsCrNumber={setWsCrNumber}
          wsVatNumber={wsVatNumber}
          setWsVatNumber={setWsVatNumber}
          wsContactEmail={wsContactEmail}
          setWsContactEmail={setWsContactEmail}
          wsPhone={wsPhone}
          setWsPhone={setWsPhone}
          wsWebsite={wsWebsite}
          setWsWebsite={setWsWebsite}
          wsAddress={wsAddress}
          setWsAddress={setWsAddress}
          departments={departments}
          onCreateDepartment={handleCreateDepartment}
          onDeleteDepartment={handleDeleteDepartment}
          wsPolicy={wsPolicy}
          setWsPolicy={setWsPolicy}
          wsPlan={wsPlan}
          setWsPlan={setWsPlan}
          wsSeats={wsSeats}
          setWsSeats={setWsSeats}
          newWsType={newWsType}
          setNewWsType={setNewWsType}
          newWsName={newWsName}
          setNewWsName={setNewWsName}
          newWsPlan={newWsPlan}
          setNewWsPlan={setNewWsPlan}
        />
        </PillTabPanel>
      )}

      {subTab === 'members' && (
        <PillTabPanel idPrefix="company" tabId="members">
        <WorkspaceMembersPanel
          isArabic={isArabic}
          workspaceName={activeWorkspaceName}
          members={members}
          memberDrafts={memberDrafts}
          setMemberDrafts={setMemberDrafts}
          isOwner={isOwner}
          busy={busy}
          onSaveMember={handleSaveMember}
        />
        </PillTabPanel>
      )}

      {subTab === 'invites' && (
        <PillTabPanel idPrefix="company" tabId="invites">
        <WorkspaceInvitesPanel
          isArabic={isArabic}
          isOwner={isOwner}
          busy={busy}
          inviteFirstName={inviteFirstName}
          setInviteFirstName={setInviteFirstName}
          inviteLastName={inviteLastName}
          setInviteLastName={setInviteLastName}
          inviteEmail={inviteEmail}
          setInviteEmail={setInviteEmail}
          invitePhone={invitePhone}
          setInvitePhone={setInvitePhone}
          inviteEmployeeId={inviteEmployeeId}
          setInviteEmployeeId={setInviteEmployeeId}
          inviteRole={inviteRole}
          setInviteRole={setInviteRole}
          inviteTitle={inviteTitle}
          setInviteTitle={setInviteTitle}
          inviteDept={inviteDept}
          setInviteDept={setInviteDept}
          inviteBranchId={inviteBranchId}
          setInviteBranchId={setInviteBranchId}
          inviteManagerId={inviteManagerId}
          setInviteManagerId={setInviteManagerId}
          inviteSendEmail={inviteSendEmail}
          setInviteSendEmail={setInviteSendEmail}
          branches={branches}
          departments={departments}
          members={members}
          issuedInvite={issuedInvite}
          invites={invites}
          onSendInvite={handleSendInvite}
          onResendInvite={handleResendInvite}
          onRevokeInvite={handleRevokeInvite}
        />
        </PillTabPanel>
      )}

      {subTab === 'sso' && isPlatformAdmin && (
        <PillTabPanel idPrefix="company" tabId="sso">
        <WorkspaceSsoPanel
          isArabic={isArabic}
          isOwner={isOwner}
          busy={busy}
          ssoConfig={ssoConfig}
          ssoProvider={ssoProvider}
          setSsoProvider={setSsoProvider}
          ssoDomain={ssoDomain}
          setSsoDomain={setSsoDomain}
          ssoStatus={ssoStatus}
          setSsoStatus={setSsoStatus}
          ssoTenantId={ssoTenantId}
          setSsoTenantId={setSsoTenantId}
          ssoClientId={ssoClientId}
          setSsoClientId={setSsoClientId}
          ssoClientSecret={ssoClientSecret}
          setSsoClientSecret={setSsoClientSecret}
          ssoEnforced={ssoEnforced}
          setSsoEnforced={setSsoEnforced}
          ssoAutoProvision={ssoAutoProvision}
          setSsoAutoProvision={setSsoAutoProvision}
          ssoAllowHrMapping={ssoAllowHrMapping}
          setSsoAllowHrMapping={setSsoAllowHrMapping}
          ssoDefaultRole={ssoDefaultRole}
          setSsoDefaultRole={setSsoDefaultRole}
          groupRows={groupRows}
          setGroupRows={setGroupRows}
          onSaveSso={handleSaveSso}
        />
        </PillTabPanel>
      )}
    </div>
  );
};
