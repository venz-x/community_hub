import type { UserRole } from "./auth";

export interface AreaBrief {
  id: number;
  city: string;
  name: string;
  slug: string;
}

export interface AreaOut extends AreaBrief {
  is_active: boolean;
}

export interface CategoriesOut {
  city: string;
  currency: string;
  currency_symbol: string;
  categories: string[];
}

export interface ContactLinks {
  tel: string;
  sms: string;
  whatsapp: string;
}

export type WorkerHubStatus = "active" | "inactive";

export interface WorkerHubOut {
  id: string;
  name: string;
  area: AreaBrief;
  landmark: string | null;
  skills: string[];
  approx_workers: number | null;
  usual_hours: string | null;
  coordinator_name: string;
  coordinator_phone: string;
  contact_links: ContactLinks;
  notes: string | null;
  status: WorkerHubStatus;
  created_at: string;
  updated_at: string;
}

export interface WorkerHubListResponse {
  items: WorkerHubOut[];
  total: number;
  page: number;
  page_size: number;
  pages: number;
}

export type PayUnit = "hour" | "day" | "fixed";

export type JobPostStatus = "open" | "filled" | "expired" | "removed";

export interface JobPostOut {
  id: string;
  title: string;
  description: string;
  category: string;
  area: AreaBrief;
  landmark: string | null;
  pay_amount: number;
  pay_unit: PayUnit;
  pay_display: string;
  is_negotiable: boolean;
  workers_needed: number;
  work_date: string | null;
  show_phone_publicly: boolean;
  contact_phone: string | null;
  contact_links: ContactLinks | null;
  status: JobPostStatus;
  expires_at: string;
  reply_count: number;
  author_id: string;
  author_name: string;
  can_manage: boolean;
  created_at: string;
  updated_at: string;
}

export interface JobPostListResponse {
  items: JobPostOut[];
  total: number;
  page: number;
  page_size: number;
  pages: number;
}

export type ReportTargetType = "job_post" | "worker_hub" | "job_reply";

export interface ReportCreate {
  target_type: ReportTargetType;
  target_id: string;
  reason: string;
}

export interface ReportOut {
  id: string;
  target_type: ReportTargetType;
  target_id: string;
  reason: string;
  status: "open" | "resolved" | "dismissed";
  created_at: string;
}

export interface ActionStatusResponse {
  ok: boolean;
  id: string;
  status: string;
}

export interface JobPostCreate {
  title: string;
  description: string;
  category: string;
  area_id: number;
  landmark?: string | null;
  pay_amount: number;
  pay_unit: PayUnit;
  is_negotiable: boolean;
  workers_needed: number;
  work_date?: string | null;
  contact_phone: string;
  show_phone_publicly: boolean;
}

export interface JobPostUpdate {
  title?: string;
  description?: string;
  category?: string;
  area_id?: number;
  landmark?: string | null;
  pay_amount?: number;
  pay_unit?: PayUnit;
  is_negotiable?: boolean;
  workers_needed?: number;
  work_date?: string | null;
  contact_phone?: string;
  show_phone_publicly?: boolean;
}

export interface JobReplyOut {
  id: string;
  job_post_id: string;
  worker_id: string;
  worker_name: string;
  display_name: string;
  phone: string | null;
  contact_links: ContactLinks | null;
  note: string | null;
  agrees_to_pay: boolean;
  counter_amount: number | null;
  is_mine: boolean;
  can_manage: boolean;
  created_at: string;
  updated_at: string;
}

export interface JobReplyListResponse {
  items: JobReplyOut[];
  total: number;
  page: number;
  page_size: number;
  pages: number;
}

export interface JobReplyCreate {
  display_name: string;
  phone: string;
  note?: string | null;
  agrees_to_pay: boolean;
  counter_amount?: number | null;
}

export interface JobReplyUpdate {
  display_name?: string;
  phone?: string;
  note?: string | null;
  agrees_to_pay?: boolean;
  counter_amount?: number | null;
}

export interface WorkerHubCreate {
  name: string;
  area_id: number;
  landmark?: string | null;
  skills: string[];
  approx_workers?: number | null;
  usual_hours?: string | null;
  coordinator_name: string;
  coordinator_phone: string;
  notes?: string | null;
  status?: WorkerHubStatus;
}

export interface WorkerHubUpdate {
  name?: string;
  area_id?: number;
  landmark?: string | null;
  skills?: string[];
  approx_workers?: number | null;
  usual_hours?: string | null;
  coordinator_name?: string;
  coordinator_phone?: string;
  notes?: string | null;
  status?: WorkerHubStatus;
}

export interface AreaCreate {
  name: string;
  city?: string;
  slug?: string | null;
  is_active?: boolean;
}

export interface AreaUpdate {
  name?: string;
  city?: string;
  slug?: string;
  is_active?: boolean;
}

export interface MyReplyOut {
  id: string;
  display_name: string;
  phone: string;
  contact_links: ContactLinks;
  note: string | null;
  agrees_to_pay: boolean;
  counter_amount: number | null;
  created_at: string;
  updated_at: string;
  job_id: string;
  job_title: string;
  job_category: string;
  job_area: AreaBrief;
  job_pay_amount: number;
  job_pay_unit: PayUnit;
  job_pay_display: string;
  job_is_negotiable: boolean;
  job_status: JobPostStatus;
}

export interface MyReplyListResponse {
  items: MyReplyOut[];
  total: number;
  page: number;
  page_size: number;
  pages: number;
}

export type AdminReportStatus = "open" | "resolved" | "dismissed";

export interface AdminReportTargetSummary {
  label: string;
  status: string;
  parent_job_id: string | null;
}

export interface AdminReportOut {
  id: string;
  target_type: ReportTargetType;
  target_id: string;
  target_summary: AdminReportTargetSummary | null;
  reporter_id: string;
  reporter_name: string;
  reporter_email: string;
  reason: string;
  status: AdminReportStatus;
  resolved_by: string | null;
  resolved_by_name: string | null;
  created_at: string;
  updated_at: string;
}

export interface AdminReportListResponse {
  items: AdminReportOut[];
  total: number;
  page: number;
  page_size: number;
  pages: number;
}

export interface ReportResolveUpdate {
  status: "resolved" | "dismissed";
  remove_target?: boolean;
}

export interface AdminUserOut {
  id: string;
  email: string;
  name: string;
  avatar_url: string | null;
  default_phone: string | null;
  role: UserRole;
  is_banned: boolean;
  created_at: string;
  updated_at: string;
}

export interface AdminUserListResponse {
  items: AdminUserOut[];
  total: number;
  page: number;
  page_size: number;
  pages: number;
}

export interface UserRoleUpdate {
  role: UserRole;
}

export interface UserBanUpdate {
  is_banned: boolean;
}
