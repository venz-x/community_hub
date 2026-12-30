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
