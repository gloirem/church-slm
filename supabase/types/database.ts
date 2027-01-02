/**
 * HAND-WRITTEN PLACEHOLDER — replace with generated types once the project exists:
 *
 *   supabase gen types typescript --project-id <ref> --schema public > supabase/types/database.ts
 *
 * The real generator needs a running Supabase project (hosted or `supabase start`).
 * Until then this file mirrors the schema of supabase/migrations as of Phase 2
 * and its gap migrations of 19 December 2026 (31 tables, 1 enum, 6 functions). The column lists were read from the catalogue
 * of the local test database, so names, nullability and defaults match the
 * migrations; the layout imitates the generator's output but has not been
 * compared with it (Relationships are left empty; the generator fills them in).
 *
 * Notes for the app:
 *   - Bilingual columns are `Json` here, as the generator would type them. Their
 *     shape is enforced by the database: see `I18nText` at the end of this file.
 *   - `status`, `published_at`, `archived_at` of workflow tables cannot be written
 *     directly: call `set_content_status`. They are in the Insert/Update types
 *     only because the generator would list them.
 *   - `contact_inquiries` has no INSERT through the API: call `submit_contact_inquiry`.
 *   - Not signed in (anon key): only the ten public-content tables are readable,
 *     and only their published / visible rows — see `PublicContentTable`.
 *   - `website_sections.content` is `Json`; its shape per section code is
 *     defined and validated by the app (src/modules/website/sections.ts).
 *   - `branches` is not readable by visitors: call `public_branches`. The app
 *     asks `my_permissions` for the user's permissions instead of reading
 *     `role_assignments` / `role_permissions`.
 *   - Schema `app` (authorisation helpers) is not exposed and is not typed here.
 */

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  public: {
    Tables: {
      comm_settings: {
        Row: {
          created_at: string
          created_by: string | null
          daily_email_cap: number
          email_enabled: boolean
          from_email: string | null
          organization_id: string
          policy_version: string
          reply_to: string | null
          sender_name: string
          site_url: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          daily_email_cap?: number
          email_enabled?: boolean
          from_email?: string | null
          organization_id: string
          policy_version?: string
          reply_to?: string | null
          sender_name: string
          site_url?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          daily_email_cap?: number
          email_enabled?: boolean
          from_email?: string | null
          organization_id?: string
          policy_version?: string
          reply_to?: string | null
          sender_name?: string
          site_url?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      ev_settings: {
        Row: {
          created_at: string
          created_by: string | null
          finance_account_id: string | null
          organization_id: string
          public_registration: boolean
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          finance_account_id?: string | null
          organization_id: string
          public_registration?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          finance_account_id?: string | null
          organization_id?: string
          public_registration?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      ev_plans: {
        Row: {
          branch_id: string
          capacity: number | null
          closed_at: string | null
          created_at: string
          created_by: string | null
          decided_at: string | null
          decided_by_name: string | null
          event_id: string
          expected_attendance: number | null
          fee_amount: number
          fee_currency: string
          fin_project_id: string | null
          id: string
          kind: string
          max_guests: number
          ministry_id: string | null
          organiser_name: string | null
          organization_id: string
          registration_closes_at: string | null
          registration_mode: string
          registration_opens_at: string | null
          return_reason: string | null
          session_id: string | null
          status: string
          submitted_at: string | null
          summary: string | null
          updated_at: string
          updated_by: string | null
          waitlist: boolean
        }
        Insert: {
          branch_id: string
          capacity?: number | null
          closed_at?: string | null
          created_at?: string
          created_by?: string | null
          decided_at?: string | null
          decided_by_name?: string | null
          event_id: string
          expected_attendance?: number | null
          fee_amount?: number
          fee_currency?: string
          fin_project_id?: string | null
          id?: string
          kind?: string
          max_guests?: number
          ministry_id?: string | null
          organiser_name?: string | null
          organization_id: string
          registration_closes_at?: string | null
          registration_mode?: string
          registration_opens_at?: string | null
          return_reason?: string | null
          session_id?: string | null
          status?: string
          submitted_at?: string | null
          summary?: string | null
          updated_at?: string
          updated_by?: string | null
          waitlist?: boolean
        }
        Update: {
          branch_id?: string
          capacity?: number | null
          closed_at?: string | null
          created_at?: string
          created_by?: string | null
          decided_at?: string | null
          decided_by_name?: string | null
          event_id?: string
          expected_attendance?: number | null
          fee_amount?: number
          fee_currency?: string
          fin_project_id?: string | null
          id?: string
          kind?: string
          max_guests?: number
          ministry_id?: string | null
          organiser_name?: string | null
          organization_id?: string
          registration_closes_at?: string | null
          registration_mode?: string
          registration_opens_at?: string | null
          return_reason?: string | null
          session_id?: string | null
          status?: string
          submitted_at?: string | null
          summary?: string | null
          updated_at?: string
          updated_by?: string | null
          waitlist?: boolean
        }
        Relationships: []
      }
      ev_programme: {
        Row: {
          created_at: string
          id: string
          note: string | null
          organization_id: string
          plan_id: string
          sort_order: number
          speaker: string | null
          starts_at: string | null
          title: string
        }
        Insert: {
          created_at?: string
          id?: string
          note?: string | null
          organization_id: string
          plan_id: string
          sort_order?: number
          speaker?: string | null
          starts_at?: string | null
          title: string
        }
        Update: {
          created_at?: string
          id?: string
          note?: string | null
          organization_id?: string
          plan_id?: string
          sort_order?: number
          speaker?: string | null
          starts_at?: string | null
          title?: string
        }
        Relationships: []
      }
      ev_team: {
        Row: {
          answered_at: string | null
          created_at: string
          id: string
          organization_id: string
          person_id: string
          plan_id: string
          role: string
          status: string
        }
        Insert: {
          answered_at?: string | null
          created_at?: string
          id?: string
          organization_id: string
          person_id: string
          plan_id: string
          role: string
          status?: string
        }
        Update: {
          answered_at?: string | null
          created_at?: string
          id?: string
          organization_id?: string
          person_id?: string
          plan_id?: string
          role?: string
          status?: string
        }
        Relationships: []
      }
      ev_budget_lines: {
        Row: {
          amount: number
          created_at: string
          currency: string
          direction: string
          id: string
          label: string
          organization_id: string
          plan_id: string
        }
        Insert: {
          amount: number
          created_at?: string
          currency?: string
          direction: string
          id?: string
          label: string
          organization_id: string
          plan_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          currency?: string
          direction?: string
          id?: string
          label?: string
          organization_id?: string
          plan_id?: string
        }
        Relationships: []
      }
      ev_registrations: {
        Row: {
          branch_id: string
          cancelled_at: string | null
          checked_in_at: string | null
          checked_in_by_name: string | null
          consent_contact: boolean
          created_at: string
          created_by: string | null
          email: string | null
          first_name: string
          guests: number
          id: string
          last_name: string
          organization_id: string
          person_id: string | null
          phone: string | null
          plan_id: string
          policy_version: string | null
          profile_id: string | null
          reminded_at: string | null
          source: string
          status: string
          ticket_code: string
          ticket_sent_at: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          branch_id: string
          cancelled_at?: string | null
          checked_in_at?: string | null
          checked_in_by_name?: string | null
          consent_contact?: boolean
          created_at?: string
          created_by?: string | null
          email?: string | null
          first_name: string
          guests?: number
          id?: string
          last_name: string
          organization_id: string
          person_id?: string | null
          phone?: string | null
          plan_id: string
          policy_version?: string | null
          profile_id?: string | null
          reminded_at?: string | null
          source: string
          status?: string
          ticket_code: string
          ticket_sent_at?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          branch_id?: string
          cancelled_at?: string | null
          checked_in_at?: string | null
          checked_in_by_name?: string | null
          consent_contact?: boolean
          created_at?: string
          created_by?: string | null
          email?: string | null
          first_name?: string
          guests?: number
          id?: string
          last_name?: string
          organization_id?: string
          person_id?: string | null
          phone?: string | null
          plan_id?: string
          policy_version?: string | null
          profile_id?: string | null
          reminded_at?: string | null
          source?: string
          status?: string
          ticket_code?: string
          ticket_sent_at?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      ev_payments: {
        Row: {
          amount: number
          created_at: string
          currency: string
          fin_entry_id: string
          fin_status: string
          id: string
          method: string
          organization_id: string
          receipt_number: string
          received_by_name: string | null
          received_on: string
          reference: string | null
          registration_id: string
        }
        Insert: {
          amount: number
          created_at?: string
          currency: string
          fin_entry_id: string
          fin_status?: string
          id?: string
          method: string
          organization_id: string
          receipt_number: string
          received_by_name?: string | null
          received_on: string
          reference?: string | null
          registration_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          currency?: string
          fin_entry_id?: string
          fin_status?: string
          id?: string
          method?: string
          organization_id?: string
          receipt_number?: string
          received_by_name?: string | null
          received_on?: string
          reference?: string | null
          registration_id?: string
        }
        Relationships: []
      }
      gov_documents: {
        Row: {
          access_level: string
          branch_id: string | null
          created_at: string
          created_by: string | null
          current_version: number | null
          description: string | null
          effective_on: string | null
          expires_on: string | null
          id: string
          kind: string
          meeting_id: string | null
          organization_id: string
          owner_name: string | null
          reference: string
          review_on: string | null
          status: string
          title: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          access_level?: string
          branch_id?: string | null
          created_at?: string
          created_by?: string | null
          current_version?: number | null
          description?: string | null
          effective_on?: string | null
          expires_on?: string | null
          id?: string
          kind: string
          meeting_id?: string | null
          organization_id: string
          owner_name?: string | null
          reference: string
          review_on?: string | null
          status?: string
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          access_level?: string
          branch_id?: string | null
          created_at?: string
          created_by?: string | null
          current_version?: number | null
          description?: string | null
          effective_on?: string | null
          expires_on?: string | null
          id?: string
          kind?: string
          meeting_id?: string | null
          organization_id?: string
          owner_name?: string | null
          reference?: string
          review_on?: string | null
          status?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      gov_document_versions: {
        Row: {
          approved_at: string | null
          approved_by_name: string | null
          author_name: string
          author_profile_id: string | null
          body: string | null
          created_at: string
          document_id: string
          file_name: string | null
          id: string
          mime_type: string | null
          note: string | null
          organization_id: string
          size_bytes: number | null
          status: string
          storage_path: string | null
          version: number
        }
        Insert: {
          approved_at?: string | null
          approved_by_name?: string | null
          author_name: string
          author_profile_id?: string | null
          body?: string | null
          created_at?: string
          document_id: string
          file_name?: string | null
          id?: string
          mime_type?: string | null
          note?: string | null
          organization_id: string
          size_bytes?: number | null
          status?: string
          storage_path?: string | null
          version: number
        }
        Update: {
          approved_at?: string | null
          approved_by_name?: string | null
          author_name?: string
          author_profile_id?: string | null
          body?: string | null
          created_at?: string
          document_id?: string
          file_name?: string | null
          id?: string
          mime_type?: string | null
          note?: string | null
          organization_id?: string
          size_bytes?: number | null
          status?: string
          storage_path?: string | null
          version?: number
        }
        Relationships: []
      }
      gov_document_readers: {
        Row: {
          created_at: string
          document_id: string
          organization_id: string
          profile_id: string
        }
        Insert: {
          created_at?: string
          document_id: string
          organization_id: string
          profile_id: string
        }
        Update: {
          created_at?: string
          document_id?: string
          organization_id?: string
          profile_id?: string
        }
        Relationships: []
      }
      gov_meetings: {
        Row: {
          body: string
          branch_id: string | null
          cancel_reason: string | null
          confidential: boolean
          created_at: string
          created_by: string | null
          ends_at: string | null
          id: string
          location: string | null
          minutes: string | null
          minutes_approved_at: string | null
          minutes_approved_by_name: string | null
          minutes_by: string | null
          minutes_by_name: string | null
          minutes_status: string
          online_link: string | null
          organiser_name: string | null
          organization_id: string
          quorum: number | null
          starts_at: string
          status: string
          title: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          body: string
          branch_id?: string | null
          cancel_reason?: string | null
          confidential?: boolean
          created_at?: string
          created_by?: string | null
          ends_at?: string | null
          id?: string
          location?: string | null
          minutes?: string | null
          minutes_approved_at?: string | null
          minutes_approved_by_name?: string | null
          minutes_by?: string | null
          minutes_by_name?: string | null
          minutes_status?: string
          online_link?: string | null
          organiser_name?: string | null
          organization_id: string
          quorum?: number | null
          starts_at: string
          status?: string
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          body?: string
          branch_id?: string | null
          cancel_reason?: string | null
          confidential?: boolean
          created_at?: string
          created_by?: string | null
          ends_at?: string | null
          id?: string
          location?: string | null
          minutes?: string | null
          minutes_approved_at?: string | null
          minutes_approved_by_name?: string | null
          minutes_by?: string | null
          minutes_by_name?: string | null
          minutes_status?: string
          online_link?: string | null
          organiser_name?: string | null
          organization_id?: string
          quorum?: number | null
          starts_at?: string
          status?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      gov_meeting_invitees: {
        Row: {
          answer: string
          attendance: string | null
          created_at: string
          id: string
          meeting_id: string
          organization_id: string
          person_id: string
          role: string
          updated_at: string
        }
        Insert: {
          answer?: string
          attendance?: string | null
          created_at?: string
          id?: string
          meeting_id: string
          organization_id: string
          person_id: string
          role?: string
          updated_at?: string
        }
        Update: {
          answer?: string
          attendance?: string | null
          created_at?: string
          id?: string
          meeting_id?: string
          organization_id?: string
          person_id?: string
          role?: string
          updated_at?: string
        }
        Relationships: []
      }
      gov_agenda_items: {
        Row: {
          created_at: string
          id: string
          meeting_id: string
          notes: string | null
          organization_id: string
          position: number
          presenter: string | null
          title: string
        }
        Insert: {
          created_at?: string
          id?: string
          meeting_id: string
          notes?: string | null
          organization_id: string
          position: number
          presenter?: string | null
          title: string
        }
        Update: {
          created_at?: string
          id?: string
          meeting_id?: string
          notes?: string | null
          organization_id?: string
          position?: number
          presenter?: string | null
          title?: string
        }
        Relationships: []
      }
      gov_resolutions: {
        Row: {
          created_at: string
          id: string
          meeting_id: string
          number: string
          organization_id: string
          outcome: string
          recorded_by_name: string
          text: string
          title: string
          votes_abstain: number | null
          votes_against: number | null
          votes_for: number | null
        }
        Insert: {
          created_at?: string
          id?: string
          meeting_id: string
          number: string
          organization_id: string
          outcome: string
          recorded_by_name: string
          text: string
          title: string
          votes_abstain?: number | null
          votes_against?: number | null
          votes_for?: number | null
        }
        Update: {
          created_at?: string
          id?: string
          meeting_id?: string
          number?: string
          organization_id?: string
          outcome?: string
          recorded_by_name?: string
          text?: string
          title?: string
          votes_abstain?: number | null
          votes_against?: number | null
          votes_for?: number | null
        }
        Relationships: []
      }
      gov_actions: {
        Row: {
          created_at: string
          done_at: string | null
          done_by_name: string | null
          done_note: string | null
          due_on: string | null
          id: string
          meeting_id: string
          organization_id: string
          person_id: string | null
          resolution_id: string | null
          status: string
          title: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          done_at?: string | null
          done_by_name?: string | null
          done_note?: string | null
          due_on?: string | null
          id?: string
          meeting_id: string
          organization_id: string
          person_id?: string | null
          resolution_id?: string | null
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          done_at?: string | null
          done_by_name?: string | null
          done_note?: string | null
          due_on?: string | null
          id?: string
          meeting_id?: string
          organization_id?: string
          person_id?: string | null
          resolution_id?: string | null
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      gov_settings: {
        Row: {
          access_review_months: number
          alert_days: number
          created_at: string
          created_by: string | null
          jurisdiction: string | null
          organization_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          access_review_months?: number
          alert_days?: number
          created_at?: string
          created_by?: string | null
          jurisdiction?: string | null
          organization_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          access_review_months?: number
          alert_days?: number
          created_at?: string
          created_by?: string | null
          jurisdiction?: string | null
          organization_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      gov_compliance_items: {
        Row: {
          area: string
          authority: string | null
          branch_id: string | null
          created_at: string
          created_by: string | null
          document_id: string | null
          frequency: string
          id: string
          jurisdiction: string | null
          last_done_on: string | null
          legal_reference: string | null
          next_due_on: string | null
          organization_id: string
          owner_person_id: string | null
          requirement: string | null
          status: string
          title: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          area: string
          authority?: string | null
          branch_id?: string | null
          created_at?: string
          created_by?: string | null
          document_id?: string | null
          frequency: string
          id?: string
          jurisdiction?: string | null
          last_done_on?: string | null
          legal_reference?: string | null
          next_due_on?: string | null
          organization_id: string
          owner_person_id?: string | null
          requirement?: string | null
          status?: string
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          area?: string
          authority?: string | null
          branch_id?: string | null
          created_at?: string
          created_by?: string | null
          document_id?: string | null
          frequency?: string
          id?: string
          jurisdiction?: string | null
          last_done_on?: string | null
          legal_reference?: string | null
          next_due_on?: string | null
          organization_id?: string
          owner_person_id?: string | null
          requirement?: string | null
          status?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      gov_compliance_checks: {
        Row: {
          by_name: string
          created_at: string
          document_id: string | null
          done_on: string
          evidence_document_id: string | null
          id: string
          item_id: string | null
          note: string | null
          organization_id: string
          result: string
        }
        Insert: {
          by_name: string
          created_at?: string
          document_id?: string | null
          done_on: string
          evidence_document_id?: string | null
          id?: string
          item_id?: string | null
          note?: string | null
          organization_id: string
          result: string
        }
        Update: {
          by_name?: string
          created_at?: string
          document_id?: string | null
          done_on?: string
          evidence_document_id?: string | null
          id?: string
          item_id?: string | null
          note?: string | null
          organization_id?: string
          result?: string
        }
        Relationships: []
      }
      gov_retention_rules: {
        Row: {
          after_period: string
          basis: string | null
          created_at: string
          created_by: string | null
          data_category: string
          description: string | null
          id: string
          keep_rule: string | null
          keep_years: number | null
          organization_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          after_period: string
          basis?: string | null
          created_at?: string
          created_by?: string | null
          data_category: string
          description?: string | null
          id?: string
          keep_rule?: string | null
          keep_years?: number | null
          organization_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          after_period?: string
          basis?: string | null
          created_at?: string
          created_by?: string | null
          data_category?: string
          description?: string | null
          id?: string
          keep_rule?: string | null
          keep_years?: number | null
          organization_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      gov_access_reviews: {
        Row: {
          assignments: number
          by_name: string
          by_profile_id: string | null
          id: string
          note: string | null
          organization_id: string
          removed: number
          reviewed_at: string
          snapshot: Json
        }
        Insert: {
          assignments: number
          by_name: string
          by_profile_id?: string | null
          id?: string
          note?: string | null
          organization_id: string
          removed?: number
          reviewed_at?: string
          snapshot: Json
        }
        Update: {
          assignments?: number
          by_name?: string
          by_profile_id?: string | null
          id?: string
          note?: string | null
          organization_id?: string
          removed?: number
          reviewed_at?: string
          snapshot?: Json
        }
        Relationships: []
      }
      gov_risks: {
        Row: {
          branch_id: string | null
          category: string
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          impact: number
          likelihood: number
          mitigation: string | null
          organization_id: string
          owner_person_id: string | null
          reference: string
          review_on: string | null
          score: number | null
          status: string
          title: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          branch_id?: string | null
          category: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          impact: number
          likelihood: number
          mitigation?: string | null
          organization_id: string
          owner_person_id?: string | null
          reference: string
          review_on?: string | null
          score?: number | null
          status?: string
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          branch_id?: string | null
          category?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          impact?: number
          likelihood?: number
          mitigation?: string | null
          organization_id?: string
          owner_person_id?: string | null
          reference?: string
          review_on?: string | null
          score?: number | null
          status?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      gov_risk_reviews: {
        Row: {
          by_name: string
          created_at: string
          id: string
          impact: number
          likelihood: number
          note: string | null
          organization_id: string
          reviewed_on: string
          risk_id: string
          status: string
        }
        Insert: {
          by_name: string
          created_at?: string
          id?: string
          impact: number
          likelihood: number
          note?: string | null
          organization_id: string
          reviewed_on: string
          risk_id: string
          status: string
        }
        Update: {
          by_name?: string
          created_at?: string
          id?: string
          impact?: number
          likelihood?: number
          note?: string | null
          organization_id?: string
          reviewed_on?: string
          risk_id?: string
          status?: string
        }
        Relationships: []
      }
      gov_assets: {
        Row: {
          kind: string
          state: string
          ministry_id: string | null
          lead: string | null
          brand: string | null
          model: string | null
          serial: string | null
          quantity: number
          supplier: string | null
          warranty_until: string | null
          life_years: number | null
          power: string | null
          tank_litres: number | null
          meter_unit: string | null
          meter_start: number | null
          meter_since: string | null
          source_key: string | null
          acquired_on: string | null
          branch_id: string | null
          category: string
          condition: string
          created_at: string
          created_by: string | null
          currency: string | null
          description: string | null
          disposed_on: string | null
          id: string
          insurance_expires_on: string | null
          location: string | null
          name: string
          organization_id: string
          ownership: string
          ownership_document_id: string | null
          reference: string
          resource_id: string | null
          responsible_person_id: string | null
          status: string
          title_reference: string | null
          updated_at: string
          updated_by: string | null
          value: number | null
          valued_on: string | null
        }
        Insert: {
          kind?: string
          state?: string
          ministry_id?: string | null
          lead?: string | null
          brand?: string | null
          model?: string | null
          serial?: string | null
          quantity?: number
          supplier?: string | null
          warranty_until?: string | null
          life_years?: number | null
          power?: string | null
          tank_litres?: number | null
          meter_unit?: string | null
          meter_start?: number | null
          meter_since?: string | null
          source_key?: string | null
          acquired_on?: string | null
          branch_id?: string | null
          category: string
          condition?: string
          created_at?: string
          created_by?: string | null
          currency?: string | null
          description?: string | null
          disposed_on?: string | null
          id?: string
          insurance_expires_on?: string | null
          location?: string | null
          name: string
          organization_id: string
          ownership?: string
          ownership_document_id?: string | null
          reference: string
          resource_id?: string | null
          responsible_person_id?: string | null
          status?: string
          title_reference?: string | null
          updated_at?: string
          updated_by?: string | null
          value?: number | null
          valued_on?: string | null
        }
        Update: {
          kind?: string
          state?: string
          ministry_id?: string | null
          lead?: string | null
          brand?: string | null
          model?: string | null
          serial?: string | null
          quantity?: number
          supplier?: string | null
          warranty_until?: string | null
          life_years?: number | null
          power?: string | null
          tank_litres?: number | null
          meter_unit?: string | null
          meter_start?: number | null
          meter_since?: string | null
          source_key?: string | null
          acquired_on?: string | null
          branch_id?: string | null
          category?: string
          condition?: string
          created_at?: string
          created_by?: string | null
          currency?: string | null
          description?: string | null
          disposed_on?: string | null
          id?: string
          insurance_expires_on?: string | null
          location?: string | null
          name?: string
          organization_id?: string
          ownership?: string
          ownership_document_id?: string | null
          reference?: string
          resource_id?: string | null
          responsible_person_id?: string | null
          status?: string
          title_reference?: string | null
          updated_at?: string
          updated_by?: string | null
          value?: number | null
          valued_on?: string | null
        }
        Relationships: []
      }
      gov_asset_events: {
        Row: {
          asset_id: string
          by_name: string
          cost: number | null
          created_at: string
          currency: string | null
          description: string
          id: string
          kind: string
          occurred_on: string
          organization_id: string
        }
        Insert: {
          asset_id: string
          by_name: string
          cost?: number | null
          created_at?: string
          currency?: string | null
          description: string
          id?: string
          kind: string
          occurred_on: string
          organization_id: string
        }
        Update: {
          asset_id?: string
          by_name?: string
          cost?: number | null
          created_at?: string
          currency?: string | null
          description?: string
          id?: string
          kind?: string
          occurred_on?: string
          organization_id?: string
        }
        Relationships: []
      }
      gov_reports: {
        Row: {
          branch_id: string | null
          created_at: string
          created_by: string | null
          date_from: string | null
          date_to: string | null
          description: string | null
          grain: string
          group_by: string
          id: string
          last_sent_at: string | null
          metrics: string[]
          ministry_id: string | null
          name: string
          organization_id: string
          owner_name: string
          owner_profile_id: string
          period: string
          schedule: string
          shared: boolean
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          branch_id?: string | null
          created_at?: string
          created_by?: string | null
          date_from?: string | null
          date_to?: string | null
          description?: string | null
          grain: string
          group_by?: string
          id?: string
          last_sent_at?: string | null
          metrics: string[]
          ministry_id?: string | null
          name: string
          organization_id: string
          owner_name: string
          owner_profile_id: string
          period: string
          schedule?: string
          shared?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          branch_id?: string | null
          created_at?: string
          created_by?: string | null
          date_from?: string | null
          date_to?: string | null
          description?: string | null
          grain?: string
          group_by?: string
          id?: string
          last_sent_at?: string | null
          metrics?: string[]
          ministry_id?: string | null
          name?: string
          organization_id?: string
          owner_name?: string
          owner_profile_id?: string
          period?: string
          schedule?: string
          shared?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      gov_dp_events: {
        Row: {
          action: string
          by_name: string
          by_profile_id: string | null
          id: string
          note: string | null
          occurred_at: string
          organization_id: string
          request_id: string
        }
        Insert: {
          action: string
          by_name: string
          by_profile_id?: string | null
          id?: string
          note?: string | null
          occurred_at?: string
          organization_id: string
          request_id: string
        }
        Update: {
          action?: string
          by_name?: string
          by_profile_id?: string | null
          id?: string
          note?: string | null
          occurred_at?: string
          organization_id?: string
          request_id?: string
        }
        Relationships: []
      }
      gov_dp_requests: {
        Row: {
          contact: string | null
          created_at: string
          created_by: string | null
          decided_at: string | null
          decided_by_name: string | null
          details: string | null
          due_on: string
          export_count: number
          id: string
          identity_checked_at: string | null
          identity_checked_by_name: string | null
          identity_method: string | null
          kind: string
          channel: string
          last_export_at: string | null
          number: string
          organization_id: string
          outcome: string | null
          person_id: string | null
          profile_id: string | null
          received_on: string
          recorded_by_name: string | null
          refusal_reason: string | null
          requester_name: string
          status: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          contact?: string | null
          created_at?: string
          created_by?: string | null
          decided_at?: string | null
          decided_by_name?: string | null
          details?: string | null
          due_on: string
          export_count?: number
          id?: string
          identity_checked_at?: string | null
          identity_checked_by_name?: string | null
          identity_method?: string | null
          kind: string
          channel: string
          last_export_at?: string | null
          number: string
          organization_id: string
          outcome?: string | null
          person_id?: string | null
          profile_id?: string | null
          received_on?: string
          recorded_by_name?: string | null
          refusal_reason?: string | null
          requester_name: string
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          contact?: string | null
          created_at?: string
          created_by?: string | null
          decided_at?: string | null
          decided_by_name?: string | null
          details?: string | null
          due_on?: string
          export_count?: number
          id?: string
          identity_checked_at?: string | null
          identity_checked_by_name?: string | null
          identity_method?: string | null
          kind?: string
          channel?: string
          last_export_at?: string | null
          number?: string
          organization_id?: string
          outcome?: string | null
          person_id?: string | null
          profile_id?: string | null
          received_on?: string
          recorded_by_name?: string | null
          refusal_reason?: string | null
          requester_name?: string
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      ev_feedback: {
        Row: {
          comment: string | null
          created_at: string
          id: string
          organization_id: string
          plan_id: string
          rating: number
          registration_id: string
        }
        Insert: {
          comment?: string | null
          created_at?: string
          id?: string
          organization_id: string
          plan_id: string
          rating: number
          registration_id: string
        }
        Update: {
          comment?: string | null
          created_at?: string
          id?: string
          organization_id?: string
          plan_id?: string
          rating?: number
          registration_id?: string
        }
        Relationships: []
      }

      comm_consents: {
        Row: {
          captured_via: string
          channel: string
          id: string
          organization_id: string
          person_id: string | null
          policy_version: string
          profile_id: string | null
          recorded_at: string
          recorded_by_name: string | null
          status: string
          topic: string
        }
        Insert: {
          captured_via: string
          channel: string
          id?: string
          organization_id: string
          person_id?: string | null
          policy_version: string
          profile_id?: string | null
          recorded_at?: string
          recorded_by_name?: string | null
          status: string
          topic: string
        }
        Update: {
          captured_via?: string
          channel?: string
          id?: string
          organization_id?: string
          person_id?: string | null
          policy_version?: string
          profile_id?: string | null
          recorded_at?: string
          recorded_by_name?: string | null
          status?: string
          topic?: string
        }
        Relationships: []
      }
      comm_templates: {
        Row: {
          active: boolean
          body: string
          created_at: string
          created_by: string | null
          id: string
          name: string
          organization_id: string
          subject: string
          topic: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          active?: boolean
          body: string
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          organization_id: string
          subject: string
          topic: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          active?: boolean
          body?: string
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          organization_id?: string
          subject?: string
          topic?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      comm_messages: {
        Row: {
          audience: string
          author_name: string | null
          body: string
          branch_id: string | null
          channels: string[]
          class_id: string | null
          created_at: string
          created_by: string | null
          decided_at: string | null
          decided_by_name: string | null
          group_id: string | null
          id: string
          ministry_id: string | null
          needs_approval: boolean
          organization_id: string
          person_types: string[]
          recipients: number | null
          return_reason: string | null
          scheduled_for: string | null
          sent_at: string | null
          status: string
          subject: string
          submitted_at: string | null
          topic: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          audience: string
          author_name?: string | null
          body: string
          branch_id?: string | null
          channels: string[]
          class_id?: string | null
          created_at?: string
          created_by?: string | null
          decided_at?: string | null
          decided_by_name?: string | null
          group_id?: string | null
          id?: string
          ministry_id?: string | null
          needs_approval?: boolean
          organization_id: string
          person_types?: string[]
          recipients?: number | null
          return_reason?: string | null
          scheduled_for?: string | null
          sent_at?: string | null
          status?: string
          subject: string
          submitted_at?: string | null
          topic: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          audience?: string
          author_name?: string | null
          body?: string
          branch_id?: string | null
          channels?: string[]
          class_id?: string | null
          created_at?: string
          created_by?: string | null
          decided_at?: string | null
          decided_by_name?: string | null
          group_id?: string | null
          id?: string
          ministry_id?: string | null
          needs_approval?: boolean
          organization_id?: string
          person_types?: string[]
          recipients?: number | null
          return_reason?: string | null
          scheduled_for?: string | null
          sent_at?: string | null
          status?: string
          subject?: string
          submitted_at?: string | null
          topic?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      comm_message_people: {
        Row: {
          id: string
          message_id: string
          organization_id: string
          person_id: string
        }
        Insert: {
          id?: string
          message_id: string
          organization_id: string
          person_id: string
        }
        Update: {
          id?: string
          message_id?: string
          organization_id?: string
          person_id?: string
        }
        Relationships: []
      }
      comm_deliveries: {
        Row: {
          attempts: number
          body: string | null
          channel: string
          created_at: string
          id: string
          kind: string
          last_error: string | null
          link: string | null
          message_id: string | null
          next_attempt_at: string
          organization_id: string
          person_id: string | null
          profile_id: string | null
          provider_ref: string | null
          recipient_name: string | null
          sent_at: string | null
          skip_reason: string | null
          status: string
          student_id: string | null
          subject: string | null
          to_email: string | null
          topic: string | null
          unsubscribe_hash: string | null
        }
        Insert: {
          attempts?: number
          body?: string | null
          channel: string
          created_at?: string
          id?: string
          kind: string
          last_error?: string | null
          link?: string | null
          message_id?: string | null
          next_attempt_at?: string
          organization_id: string
          person_id?: string | null
          profile_id?: string | null
          provider_ref?: string | null
          recipient_name?: string | null
          sent_at?: string | null
          skip_reason?: string | null
          status?: string
          student_id?: string | null
          subject?: string | null
          to_email?: string | null
          topic?: string | null
          unsubscribe_hash?: string | null
        }
        Update: {
          attempts?: number
          body?: string | null
          channel?: string
          created_at?: string
          id?: string
          kind?: string
          last_error?: string | null
          link?: string | null
          message_id?: string | null
          next_attempt_at?: string
          organization_id?: string
          person_id?: string | null
          profile_id?: string | null
          provider_ref?: string | null
          recipient_name?: string | null
          sent_at?: string | null
          skip_reason?: string | null
          status?: string
          student_id?: string | null
          subject?: string | null
          to_email?: string | null
          topic?: string | null
          unsubscribe_hash?: string | null
        }
        Relationships: []
      }
      notifications: {
        Row: {
          body: string | null
          created_at: string
          id: string
          link: string | null
          message_id: string | null
          organization_id: string
          profile_id: string
          read_at: string | null
          source_kind: string
          title: string
          topic: string
        }
        Insert: {
          body?: string | null
          created_at?: string
          id?: string
          link?: string | null
          message_id?: string | null
          organization_id: string
          profile_id: string
          read_at?: string | null
          source_kind: string
          title: string
          topic: string
        }
        Update: {
          body?: string | null
          created_at?: string
          id?: string
          link?: string | null
          message_id?: string | null
          organization_id?: string
          profile_id?: string
          read_at?: string | null
          source_kind?: string
          title?: string
          topic?: string
        }
        Relationships: []
      }
      access_logs: {
        Row: {
          detail: Json | null
          event: string
          id: string
          ip: string | null
          occurred_at: string
          organization_id: string | null
          profile_id: string | null
          user_agent: string | null
        }
        Insert: {
          detail?: Json | null
          event: string
          id?: string
          ip?: string | null
          occurred_at?: string
          organization_id?: string | null
          profile_id?: string | null
          user_agent?: string | null
        }
        Update: {
          detail?: Json | null
          event?: string
          id?: string
          ip?: string | null
          occurred_at?: string
          organization_id?: string | null
          profile_id?: string | null
          user_agent?: string | null
        }
        Relationships: []
      }
      announcements: {
        Row: {
          archived_at: string | null
          body: Json | null
          branch_id: string | null
          created_at: string
          created_by: string | null
          ends_at: string | null
          id: string
          organization_id: string
          published_at: string | null
          starts_at: string | null
          status: Database["public"]["Enums"]["content_status"]
          title: Json
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          archived_at?: string | null
          body?: Json | null
          branch_id?: string | null
          created_at?: string
          created_by?: string | null
          ends_at?: string | null
          id?: string
          organization_id: string
          published_at?: string | null
          starts_at?: string | null
          status?: Database["public"]["Enums"]["content_status"]
          title: Json
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          archived_at?: string | null
          body?: Json | null
          branch_id?: string | null
          created_at?: string
          created_by?: string | null
          ends_at?: string | null
          id?: string
          organization_id?: string
          published_at?: string | null
          starts_at?: string | null
          status?: Database["public"]["Enums"]["content_status"]
          title?: Json
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      audit_logs: {
        Row: {
          action: string
          actor_profile_id: string | null
          changed_columns: string[] | null
          id: string
          ip: string | null
          new_values: Json | null
          occurred_at: string
          old_values: Json | null
          organization_id: string | null
          request_id: string | null
          row_id: string | null
          table_name: string
        }
        Insert: {
          action: string
          actor_profile_id?: string | null
          changed_columns?: string[] | null
          id?: string
          ip?: string | null
          new_values?: Json | null
          occurred_at?: string
          old_values?: Json | null
          organization_id?: string | null
          request_id?: string | null
          row_id?: string | null
          table_name: string
        }
        Update: {
          action?: string
          actor_profile_id?: string | null
          changed_columns?: string[] | null
          id?: string
          ip?: string | null
          new_values?: Json | null
          occurred_at?: string
          old_values?: Json | null
          organization_id?: string | null
          request_id?: string | null
          row_id?: string | null
          table_name?: string
        }
        Relationships: []
      }
      branches: {
        Row: {
          addr_number: string | null
          addr_avenue: string | null
          addr_quarter: string | null
          addr_commune: string | null
          addr_city: string | null
          addr_country: string | null
          address: string | null
          email: string | null
          founded_on: string | null
          location: string | null
          pastor_name: string | null
          phone: string | null
          archived_at: string | null
          code: string
          created_at: string
          created_by: string | null
          id: string
          is_headquarters: boolean
          name: string
          organization_id: string
          region_id: string | null
          service_times: Json | null
          status: string
          timezone: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          addr_number?: string | null
          addr_avenue?: string | null
          addr_quarter?: string | null
          addr_commune?: string | null
          addr_city?: string | null
          addr_country?: string | null
          address?: string | null
          email?: string | null
          founded_on?: string | null
          location?: string | null
          pastor_name?: string | null
          phone?: string | null
          archived_at?: string | null
          code: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_headquarters?: boolean
          name: string
          organization_id: string
          region_id?: string | null
          service_times?: Json | null
          status?: string
          timezone?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          addr_number?: string | null
          addr_avenue?: string | null
          addr_quarter?: string | null
          addr_commune?: string | null
          addr_city?: string | null
          addr_country?: string | null
          address?: string | null
          email?: string | null
          founded_on?: string | null
          location?: string | null
          pastor_name?: string | null
          phone?: string | null
          archived_at?: string | null
          code?: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_headquarters?: boolean
          name?: string
          organization_id?: string
          region_id?: string | null
          service_times?: Json | null
          status?: string
          timezone?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      consent_records: {
        Row: {
          captured_via: string
          channel: string | null
          id: string
          organization_id: string
          person_id: string
          policy_version: string
          purpose: string
          recorded_at: string
          recorded_by: string | null
          status: string
        }
        Insert: {
          captured_via: string
          channel?: string | null
          id?: string
          organization_id: string
          person_id: string
          policy_version: string
          purpose: string
          recorded_at?: string
          recorded_by?: string | null
          status: string
        }
        Update: {
          captured_via?: string
          channel?: string | null
          id?: string
          organization_id?: string
          person_id?: string
          policy_version?: string
          purpose?: string
          recorded_at?: string
          recorded_by?: string | null
          status?: string
        }
        Relationships: []
      }
      contact_inquiries: {
        Row: {
          branch_id: string | null
          consent_given: boolean
          created_at: string
          created_by: string | null
          email: string | null
          handled_by: string | null
          id: string
          kind: string
          message: string | null
          name: string
          organization_id: string
          phone: string | null
          preferred_locale: string | null
          status: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          branch_id?: string | null
          consent_given: boolean
          created_at?: string
          created_by?: string | null
          email?: string | null
          handled_by?: string | null
          id?: string
          kind: string
          message?: string | null
          name: string
          organization_id: string
          phone?: string | null
          preferred_locale?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          branch_id?: string | null
          consent_given?: boolean
          created_at?: string
          created_by?: string | null
          email?: string | null
          handled_by?: string | null
          id?: string
          kind?: string
          message?: string | null
          name?: string
          organization_id?: string
          phone?: string | null
          preferred_locale?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      content_revisions: {
        Row: {
          action: string
          actor_profile_id: string | null
          branch_id: string | null
          created_at: string
          created_by: string | null
          entity_id: string
          entity_table: string
          from_status: Database["public"]["Enums"]["content_status"]
          id: string
          organization_id: string
          snapshot: Json
          to_status: Database["public"]["Enums"]["content_status"]
        }
        Insert: {
          action: string
          actor_profile_id?: string | null
          branch_id?: string | null
          created_at?: string
          created_by?: string | null
          entity_id: string
          entity_table: string
          from_status: Database["public"]["Enums"]["content_status"]
          id?: string
          organization_id: string
          snapshot: Json
          to_status: Database["public"]["Enums"]["content_status"]
        }
        Update: {
          action?: string
          actor_profile_id?: string | null
          branch_id?: string | null
          created_at?: string
          created_by?: string | null
          entity_id?: string
          entity_table?: string
          from_status?: Database["public"]["Enums"]["content_status"]
          id?: string
          organization_id?: string
          snapshot?: Json
          to_status?: Database["public"]["Enums"]["content_status"]
        }
        Relationships: []
      }
      currencies: {
        Row: {
          code: string
          created_at: string
          is_active: boolean
          minor_units: number
          name: Json
        }
        Insert: {
          code: string
          created_at?: string
          is_active?: boolean
          minor_units?: number
          name: Json
        }
        Update: {
          code?: string
          created_at?: string
          is_active?: boolean
          minor_units?: number
          name?: Json
        }
        Relationships: []
      }
      events: {
        Row: {
          archived_at: string | null
          branch_id: string | null
          capacity: number | null
          created_at: string
          created_by: string | null
          description: Json | null
          ends_at: string | null
          id: string
          image_media_id: string | null
          is_all_day: boolean
          is_public: boolean
          organization_id: string
          published_at: string | null
          registration_open: boolean
          slug: string
          starts_at: string
          status: Database["public"]["Enums"]["content_status"]
          title: Json
          updated_at: string
          updated_by: string | null
          venue: string | null
        }
        Insert: {
          archived_at?: string | null
          branch_id?: string | null
          capacity?: number | null
          created_at?: string
          created_by?: string | null
          description?: Json | null
          ends_at?: string | null
          id?: string
          image_media_id?: string | null
          is_all_day?: boolean
          is_public?: boolean
          organization_id: string
          published_at?: string | null
          registration_open?: boolean
          slug: string
          starts_at: string
          status?: Database["public"]["Enums"]["content_status"]
          title: Json
          updated_at?: string
          updated_by?: string | null
          venue?: string | null
        }
        Update: {
          archived_at?: string | null
          branch_id?: string | null
          capacity?: number | null
          created_at?: string
          created_by?: string | null
          description?: Json | null
          ends_at?: string | null
          id?: string
          image_media_id?: string | null
          is_all_day?: boolean
          is_public?: boolean
          organization_id?: string
          published_at?: string | null
          registration_open?: boolean
          slug?: string
          starts_at?: string
          status?: Database["public"]["Enums"]["content_status"]
          title?: Json
          updated_at?: string
          updated_by?: string | null
          venue?: string | null
        }
        Relationships: []
      }
      followup_contacts: {
        Row: {
          actor_profile_id: string | null
          branch_id: string
          contacted_on: string
          created_at: string
          followup_id: string
          from_stage_id: string | null
          id: string
          kind: string
          note: string | null
          organization_id: string
          to_stage_id: string | null
        }
        Insert: {
          actor_profile_id?: string | null
          branch_id: string
          contacted_on?: string
          created_at?: string
          followup_id: string
          from_stage_id?: string | null
          id?: string
          kind: string
          note?: string | null
          organization_id: string
          to_stage_id?: string | null
        }
        Update: {
          actor_profile_id?: string | null
          branch_id?: string
          contacted_on?: string
          created_at?: string
          followup_id?: string
          from_stage_id?: string | null
          id?: string
          kind?: string
          note?: string | null
          organization_id?: string
          to_stage_id?: string | null
        }
        Relationships: []
      }
      followup_stages: {
        Row: {
          archived_at: string | null
          code: string
          created_at: string
          created_by: string | null
          due_days: number
          id: string
          name: Json
          organization_id: string
          sort_order: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          archived_at?: string | null
          code: string
          created_at?: string
          created_by?: string | null
          due_days?: number
          id?: string
          name: Json
          organization_id: string
          sort_order: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          archived_at?: string | null
          code?: string
          created_at?: string
          created_by?: string | null
          due_days?: number
          id?: string
          name?: Json
          organization_id?: string
          sort_order?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      followups: {
        Row: {
          assigned_profile_id: string | null
          branch_id: string
          closed_at: string | null
          created_at: string
          created_by: string | null
          due_on: string | null
          first_visit_on: string
          id: string
          organization_id: string
          outcome: string | null
          person_id: string
          source: string | null
          stage_id: string
          stage_since: string
          status: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          assigned_profile_id?: string | null
          branch_id: string
          closed_at?: string | null
          created_at?: string
          created_by?: string | null
          due_on?: string | null
          first_visit_on?: string
          id?: string
          organization_id: string
          outcome?: string | null
          person_id: string
          source?: string | null
          stage_id: string
          stage_since?: string
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          assigned_profile_id?: string | null
          branch_id?: string
          closed_at?: string | null
          created_at?: string
          created_by?: string | null
          due_on?: string | null
          first_visit_on?: string
          id?: string
          organization_id?: string
          outcome?: string | null
          person_id?: string
          source?: string | null
          stage_id?: string
          stage_since?: string
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      households: {
        Row: {
          named_by_hand: boolean
          address: string | null
          archived_at: string | null
          archived_by: string | null
          branch_id: string
          created_at: string
          created_by: string | null
          id: string
          name: string
          organization_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          named_by_hand?: boolean
          address?: string | null
          archived_at?: string | null
          archived_by?: string | null
          branch_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          organization_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          named_by_hand?: boolean
          address?: string | null
          archived_at?: string | null
          archived_by?: string | null
          branch_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          organization_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      invitations: {
        Row: {
          accepted_at: string | null
          accepted_by: string | null
          branch_id: string | null
          created_at: string
          created_by: string | null
          email: string
          expires_at: string
          id: string
          invited_by: string | null
          organization_id: string
          person_id: string | null
          phone: string | null
          region_id: string | null
          role_id: string
          scope_type: string
          status: string
          token_hash: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          accepted_at?: string | null
          accepted_by?: string | null
          branch_id?: string | null
          created_at?: string
          created_by?: string | null
          email: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          organization_id: string
          person_id?: string | null
          phone?: string | null
          region_id?: string | null
          role_id: string
          scope_type: string
          status?: string
          token_hash: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          accepted_at?: string | null
          accepted_by?: string | null
          branch_id?: string | null
          created_at?: string
          created_by?: string | null
          email?: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          organization_id?: string
          person_id?: string | null
          phone?: string | null
          region_id?: string | null
          role_id?: string
          scope_type?: string
          status?: string
          token_hash?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      media_assets: {
        Row: {
          alt: Json | null
          archived_at: string | null
          branch_id: string | null
          bytes: number | null
          created_at: string
          created_by: string | null
          height: number | null
          id: string
          is_public: boolean
          mime_type: string
          organization_id: string
          static_path: string | null
          storage_path: string
          updated_at: string
          updated_by: string | null
          width: number | null
        }
        Insert: {
          alt?: Json | null
          archived_at?: string | null
          branch_id?: string | null
          bytes?: number | null
          created_at?: string
          created_by?: string | null
          height?: number | null
          id?: string
          is_public?: boolean
          mime_type: string
          organization_id: string
          static_path?: string | null
          storage_path: string
          updated_at?: string
          updated_by?: string | null
          width?: number | null
        }
        Update: {
          alt?: Json | null
          archived_at?: string | null
          branch_id?: string | null
          bytes?: number | null
          created_at?: string
          created_by?: string | null
          height?: number | null
          id?: string
          is_public?: boolean
          mime_type?: string
          organization_id?: string
          static_path?: string | null
          storage_path?: string
          updated_at?: string
          updated_by?: string | null
          width?: number | null
        }
        Relationships: []
      }
      member_status_history: {
        Row: {
          actor_profile_id: string | null
          branch_id: string
          change_type: string
          created_at: string
          effective_on: string
          from_branch_id: string | null
          from_status: string | null
          id: string
          member_id: string
          organization_id: string
          person_id: string
          reason: string | null
          to_status: string
        }
        Insert: {
          actor_profile_id?: string | null
          branch_id: string
          change_type: string
          created_at?: string
          effective_on?: string
          from_branch_id?: string | null
          from_status?: string | null
          id?: string
          member_id: string
          organization_id: string
          person_id: string
          reason?: string | null
          to_status: string
        }
        Update: {
          actor_profile_id?: string | null
          branch_id?: string
          change_type?: string
          created_at?: string
          effective_on?: string
          from_branch_id?: string | null
          from_status?: string | null
          id?: string
          member_id?: string
          organization_id?: string
          person_id?: string
          reason?: string | null
          to_status?: string
        }
        Relationships: []
      }
      ministries: {
        Row: {
          meeting_time: string | null
          branch_id: string | null
          code: string
          created_at: string
          created_by: string | null
          id: string
          kind: string
          name: string
          organization_id: string
          purpose: string | null
          status: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          meeting_time?: string | null
          branch_id?: string | null
          code: string
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          name: string
          organization_id: string
          purpose?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          meeting_time?: string | null
          branch_id?: string | null
          code?: string
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          name?: string
          organization_id?: string
          purpose?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      ministry_members: {
        Row: {
          appointed_by: string | null
          availability: string | null
          created_at: string
          created_by: string | null
          id: string
          joined_on: string
          left_on: string | null
          left_reason: string | null
          ministry_id: string
          organization_id: string
          person_id: string
          role: string
          skills: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          appointed_by?: string | null
          availability?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          joined_on?: string
          left_on?: string | null
          left_reason?: string | null
          ministry_id: string
          organization_id: string
          person_id: string
          role?: string
          skills?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          appointed_by?: string | null
          availability?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          joined_on?: string
          left_on?: string | null
          left_reason?: string | null
          ministry_id?: string
          organization_id?: string
          person_id?: string
          role?: string
          skills?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      ministry_objectives: {
        Row: {
          created_at: string
          created_by: string | null
          expected_outcome: string | null
          id: string
          ministry_id: string
          organization_id: string
          owner_person_id: string | null
          period: string
          progress: number
          status: string
          title: string
          updated_at: string
          updated_by: string | null
          year: number
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          expected_outcome?: string | null
          id?: string
          ministry_id: string
          organization_id: string
          owner_person_id?: string | null
          period?: string
          progress?: number
          status?: string
          title: string
          updated_at?: string
          updated_by?: string | null
          year: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          expected_outcome?: string | null
          id?: string
          ministry_id?: string
          organization_id?: string
          owner_person_id?: string | null
          period?: string
          progress?: number
          status?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
          year?: number
        }
        Relationships: []
      }
      ministry_activities: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          ends_on: string | null
          id: string
          kind: string
          location: string | null
          ministry_id: string
          organization_id: string
          outcome: string | null
          participants: number | null
          starts_at: string | null
          starts_on: string
          status: string
          title: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          ends_on?: string | null
          id?: string
          kind?: string
          location?: string | null
          ministry_id: string
          organization_id: string
          outcome?: string | null
          participants?: number | null
          starts_at?: string | null
          starts_on: string
          status?: string
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          ends_on?: string | null
          id?: string
          kind?: string
          location?: string | null
          ministry_id?: string
          organization_id?: string
          outcome?: string | null
          participants?: number | null
          starts_at?: string | null
          starts_on?: string
          status?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      ministry_meeting_items: {
        Row: {
          activity_id: string
          body: string
          created_at: string
          created_by: string | null
          done: boolean
          due_on: string | null
          id: string
          kind: string
          organization_id: string
          owner_person_id: string | null
          sort_order: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          activity_id: string
          body: string
          created_at?: string
          created_by?: string | null
          done?: boolean
          due_on?: string | null
          id?: string
          kind: string
          organization_id: string
          owner_person_id?: string | null
          sort_order?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          activity_id?: string
          body?: string
          created_at?: string
          created_by?: string | null
          done?: boolean
          due_on?: string | null
          id?: string
          kind?: string
          organization_id?: string
          owner_person_id?: string | null
          sort_order?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      ministry_attendance: {
        Row: {
          activity_id: string
          created_at: string
          created_by: string | null
          id: string
          organization_id: string
          person_id: string
          present: boolean
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          activity_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          organization_id: string
          person_id: string
          present?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          activity_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          organization_id?: string
          person_id?: string
          present?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      ministry_tasks: {
        Row: {
          activity_id: string | null
          approved_at: string | null
          approved_by: string | null
          assignee_person_id: string | null
          created_at: string
          created_by: string | null
          depends_on: string | null
          description: string | null
          due_on: string | null
          id: string
          ministry_id: string
          organization_id: string
          priority: string
          progress: number
          status: string
          title: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          activity_id?: string | null
          approved_at?: string | null
          approved_by?: string | null
          assignee_person_id?: string | null
          created_at?: string
          created_by?: string | null
          depends_on?: string | null
          description?: string | null
          due_on?: string | null
          id?: string
          ministry_id: string
          organization_id: string
          priority?: string
          progress?: number
          status?: string
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          activity_id?: string | null
          approved_at?: string | null
          approved_by?: string | null
          assignee_person_id?: string | null
          created_at?: string
          created_by?: string | null
          depends_on?: string | null
          description?: string | null
          due_on?: string | null
          id?: string
          ministry_id?: string
          organization_id?: string
          priority?: string
          progress?: number
          status?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      ministry_task_comments: {
        Row: {
          author: string | null
          author_name: string | null
          body: string
          created_at: string
          id: string
          link: string | null
          organization_id: string
          task_id: string
        }
        Insert: {
          author?: string | null
          author_name?: string | null
          body: string
          created_at?: string
          id?: string
          link?: string | null
          organization_id: string
          task_id: string
        }
        Update: {
          author?: string | null
          author_name?: string | null
          body?: string
          created_at?: string
          id?: string
          link?: string | null
          organization_id?: string
          task_id?: string
        }
        Relationships: []
      }
      ministry_announcements: {
        Row: {
          author_name: string | null
          body: string
          created_at: string
          created_by: string | null
          id: string
          link: string | null
          ministry_id: string
          organization_id: string
          pinned: boolean
          title: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          author_name?: string | null
          body: string
          created_at?: string
          created_by?: string | null
          id?: string
          link?: string | null
          ministry_id: string
          organization_id: string
          pinned?: boolean
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          author_name?: string | null
          body?: string
          created_at?: string
          created_by?: string | null
          id?: string
          link?: string | null
          ministry_id?: string
          organization_id?: string
          pinned?: boolean
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      ministry_reports: {
        Row: {
          achievements: string | null
          acknowledged_at: string | null
          acknowledged_by: string | null
          activities: string | null
          challenges: string | null
          created_at: string
          created_by: string | null
          expenditure_usd: number | null
          feedback: string | null
          id: string
          ministry_id: string
          organization_id: string
          participation: number | null
          period_kind: string
          period_start: string
          recommendations: string | null
          status: string
          submitted_at: string | null
          submitted_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          achievements?: string | null
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          activities?: string | null
          challenges?: string | null
          created_at?: string
          created_by?: string | null
          expenditure_usd?: number | null
          feedback?: string | null
          id?: string
          ministry_id: string
          organization_id: string
          participation?: number | null
          period_kind: string
          period_start: string
          recommendations?: string | null
          status?: string
          submitted_at?: string | null
          submitted_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          achievements?: string | null
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          activities?: string | null
          challenges?: string | null
          created_at?: string
          created_by?: string | null
          expenditure_usd?: number | null
          feedback?: string | null
          id?: string
          ministry_id?: string
          organization_id?: string
          participation?: number | null
          period_kind?: string
          period_start?: string
          recommendations?: string | null
          status?: string
          submitted_at?: string | null
          submitted_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      ministry_budgets: {
        Row: {
          created_at: string
          created_by: string | null
          decided_at: string | null
          decided_by: string | null
          decided_by_name: string | null
          decision_note: string | null
          id: string
          ministry_id: string
          note: string | null
          organization_id: string
          status: string
          submitted_at: string | null
          submitted_by: string | null
          updated_at: string
          updated_by: string | null
          year: number
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          decided_at?: string | null
          decided_by?: string | null
          decided_by_name?: string | null
          decision_note?: string | null
          id?: string
          ministry_id: string
          note?: string | null
          organization_id: string
          status?: string
          submitted_at?: string | null
          submitted_by?: string | null
          updated_at?: string
          updated_by?: string | null
          year: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          decided_at?: string | null
          decided_by?: string | null
          decided_by_name?: string | null
          decision_note?: string | null
          id?: string
          ministry_id?: string
          note?: string | null
          organization_id?: string
          status?: string
          submitted_at?: string | null
          submitted_by?: string | null
          updated_at?: string
          updated_by?: string | null
          year?: number
        }
        Relationships: []
      }
      ministry_budget_lines: {
        Row: {
          amount_usd: number
          budget_id: string
          created_at: string
          created_by: string | null
          id: string
          label: string
          organization_id: string
          rubric: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          amount_usd: number
          budget_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          label: string
          organization_id: string
          rubric?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          amount_usd?: number
          budget_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          label?: string
          organization_id?: string
          rubric?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      social_settings: {
        Row: {
          bereavement_scale: Json
          created_at: string
          created_by: string | null
          fund_account_id: string | null
          fund_split: Json
          max_urgent_per_year: number
          ministry_id: string
          organization_id: string
          reserve_floor_usd: number
          threshold_cdf: number
          threshold_usd: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          bereavement_scale?: Json
          created_at?: string
          created_by?: string | null
          fund_account_id?: string | null
          fund_split?: Json
          max_urgent_per_year?: number
          ministry_id: string
          organization_id: string
          reserve_floor_usd?: number
          threshold_cdf?: number
          threshold_usd?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          bereavement_scale?: Json
          created_at?: string
          created_by?: string | null
          fund_account_id?: string | null
          fund_split?: Json
          max_urgent_per_year?: number
          ministry_id?: string
          organization_id?: string
          reserve_floor_usd?: number
          threshold_cdf?: number
          threshold_usd?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      social_register_reviews: {
        Row: { id: string; organization_id: string; entry_id: string; kept: boolean; next_review_on: string | null; exit_reason: string | null; criteria: number[]; note: string | null; reviewed_by: string | null; reviewed_by_name: string | null; created_at: string }
        Insert: { id?: string; organization_id: string; entry_id: string; kept: boolean; next_review_on?: string | null; exit_reason?: string | null; criteria?: number[]; note?: string | null; reviewed_by?: string | null; reviewed_by_name?: string | null; created_at?: string }
        Update: { id?: string; organization_id?: string; entry_id?: string; kept?: boolean; next_review_on?: string | null; exit_reason?: string | null; criteria?: number[]; note?: string | null; reviewed_by?: string | null; reviewed_by_name?: string | null; created_at?: string }
        Relationships: []
      }
      social_register_audits: {
        Row: { id: string; organization_id: string; month: string; entries: number; done_by: string | null; done_by_name: string | null; created_at: string }
        Insert: { id?: string; organization_id: string; month: string; entries: number; done_by?: string | null; done_by_name?: string | null; created_at?: string }
        Update: { id?: string; organization_id?: string; month?: string; entries?: number; done_by?: string | null; done_by_name?: string | null; created_at?: string }
        Relationships: []
      }
      social_oncall: {
        Row: { id: string; organization_id: string; week_start: string; name: string; phone: string | null; created_at: string; updated_at: string; created_by: string | null; updated_by: string | null }
        Insert: { id?: string; organization_id: string; week_start: string; name: string; phone?: string | null; created_at?: string; updated_at?: string; created_by?: string | null; updated_by?: string | null }
        Update: { id?: string; organization_id?: string; week_start?: string; name?: string; phone?: string | null; created_at?: string; updated_at?: string; created_by?: string | null; updated_by?: string | null }
        Relationships: []
      }
      social_reports: {
        Row: { id: string; organization_id: string; year: number; texts: Json; created_at: string; updated_at: string; created_by: string | null; updated_by: string | null }
        Insert: { id?: string; organization_id: string; year: number; texts?: Json; created_at?: string; updated_at?: string; created_by?: string | null; updated_by?: string | null }
        Update: { id?: string; organization_id?: string; year?: number; texts?: Json; created_at?: string; updated_at?: string; created_by?: string | null; updated_by?: string | null }
        Relationships: []
      }
      social_statements: {
        Row: { id: string; organization_id: string; month: string; counted_usd: number | null; counted_cdf: number | null; treasurer_by: string | null; treasurer_name: string | null; treasurer_at: string | null; lead_by: string | null; lead_name: string | null; lead_at: string | null; created_at: string; updated_at: string; created_by: string | null; updated_by: string | null }
        Insert: { id?: string; organization_id: string; month: string; counted_usd?: number | null; counted_cdf?: number | null; treasurer_by?: string | null; treasurer_name?: string | null; treasurer_at?: string | null; lead_by?: string | null; lead_name?: string | null; lead_at?: string | null; created_at?: string; updated_at?: string; created_by?: string | null; updated_by?: string | null }
        Update: { id?: string; organization_id?: string; month?: string; counted_usd?: number | null; counted_cdf?: number | null; treasurer_by?: string | null; treasurer_name?: string | null; treasurer_at?: string | null; lead_by?: string | null; lead_name?: string | null; lead_at?: string | null; created_at?: string; updated_at?: string; created_by?: string | null; updated_by?: string | null }
        Relationships: []
      }
      social_beneficiaries: {
        Row: {
          sex: string | null
          family: string | null
          school: string | null
          sponsor: string | null
          facility: string | null
          archived_at: string | null
          birth_year: number | null
          category: string
          created_at: string
          created_by: string | null
          full_name: string
          guardian: string | null
          household_size: number | null
          id: string
          notes: string | null
          number: string
          organization_id: string
          person_id: string | null
          phone: string | null
          place: string | null
          team_member: boolean
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          sex?: string | null
          family?: string | null
          school?: string | null
          sponsor?: string | null
          facility?: string | null
          archived_at?: string | null
          birth_year?: number | null
          category?: string
          created_at?: string
          created_by?: string | null
          full_name: string
          guardian?: string | null
          household_size?: number | null
          id?: string
          notes?: string | null
          number?: string
          organization_id: string
          person_id?: string | null
          phone?: string | null
          place?: string | null
          team_member?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          sex?: string | null
          family?: string | null
          school?: string | null
          sponsor?: string | null
          facility?: string | null
          archived_at?: string | null
          birth_year?: number | null
          category?: string
          created_at?: string
          created_by?: string | null
          full_name?: string
          guardian?: string | null
          household_size?: number | null
          id?: string
          notes?: string | null
          number?: string
          organization_id?: string
          person_id?: string | null
          phone?: string | null
          place?: string | null
          team_member?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      social_partners: {
        Row: {
          phone: string | null
          terms: string | null
          active: boolean
          contact: string | null
          created_at: string
          created_by: string | null
          id: string
          kind: string
          name: string
          organization_id: string
          services: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          phone?: string | null
          terms?: string | null
          active?: boolean
          contact?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          name: string
          organization_id: string
          services?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          phone?: string | null
          terms?: string | null
          active?: boolean
          contact?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          name?: string
          organization_id?: string
          services?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      social_cases: {
        Row: {
          danger_on: string | null
          danger_note: string | null
          reported_by: string | null
          details: Json
          steps: Json
          beneficiary_id: string
          closed_on: string | null
          created_at: string
          created_by: string | null
          follow_up_on: string | null
          id: string
          number: string
          opened_on: string
          organization_id: string
          partner_id: string | null
          priority: string
          recorded_by_name: string | null
          respond_by: string | null
          status: string
          summary: string
          type: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          danger_on?: string | null
          danger_note?: string | null
          reported_by?: string | null
          details?: Json
          steps?: Json
          beneficiary_id: string
          closed_on?: string | null
          created_at?: string
          created_by?: string | null
          follow_up_on?: string | null
          id?: string
          number?: string
          opened_on?: string
          organization_id: string
          partner_id?: string | null
          priority?: string
          recorded_by_name?: string | null
          respond_by?: string | null
          status?: string
          summary: string
          type: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          danger_on?: string | null
          danger_note?: string | null
          reported_by?: string | null
          details?: Json
          steps?: Json
          beneficiary_id?: string
          closed_on?: string | null
          created_at?: string
          created_by?: string | null
          follow_up_on?: string | null
          id?: string
          number?: string
          opened_on?: string
          organization_id?: string
          partner_id?: string | null
          priority?: string
          recorded_by_name?: string | null
          respond_by?: string | null
          status?: string
          summary?: string
          type?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      social_income: {
        Row: {
          amount: number
          created_at: string
          currency: string
          decided_at: string | null
          decided_by: string | null
          decided_by_name: string | null
          decision_note: string | null
          donor: string | null
          fin_entry_id: string | null
          heading: string | null
          id: string
          note: string | null
          number: string
          organization_id: string
          receipt_given: boolean
          received_on: string
          received_with: string | null
          recorded_by: string | null
          recorded_by_name: string | null
          source: string
          status: string
        }
        Insert: {
          amount: number
          created_at?: string
          currency: string
          decided_at?: string | null
          decided_by?: string | null
          decided_by_name?: string | null
          decision_note?: string | null
          donor?: string | null
          fin_entry_id?: string | null
          heading?: string | null
          id?: string
          note?: string | null
          number: string
          organization_id: string
          receipt_given?: boolean
          received_on: string
          received_with?: string | null
          recorded_by?: string | null
          recorded_by_name?: string | null
          source: string
          status?: string
        }
        Update: {
          amount?: number
          created_at?: string
          currency?: string
          decided_at?: string | null
          decided_by?: string | null
          decided_by_name?: string | null
          decision_note?: string | null
          donor?: string | null
          fin_entry_id?: string | null
          heading?: string | null
          id?: string
          note?: string | null
          number?: string
          organization_id?: string
          receipt_given?: boolean
          received_on?: string
          received_with?: string | null
          recorded_by?: string | null
          recorded_by_name?: string | null
          source?: string
          status?: string
        }
        Relationships: []
      }
      social_visits: {
        Row: {
          case_id: string
          created_at: string
          danger: boolean
          id: string
          needs: string | null
          observations: string
          organization_id: string
          place: string
          recommended_priority: string
          recorded_by: string | null
          recorded_by_name: string | null
          visited_on: string
          visitors: string
        }
        Insert: {
          case_id: string
          created_at?: string
          danger?: boolean
          id?: string
          needs?: string | null
          observations: string
          organization_id: string
          place: string
          recommended_priority: string
          recorded_by?: string | null
          recorded_by_name?: string | null
          visited_on: string
          visitors: string
        }
        Update: {
          case_id?: string
          created_at?: string
          danger?: boolean
          id?: string
          needs?: string | null
          observations?: string
          organization_id?: string
          place?: string
          recommended_priority?: string
          recorded_by?: string | null
          recorded_by_name?: string | null
          visited_on?: string
          visitors?: string
        }
        Relationships: []
      }
      social_aid_files: {
        Row: {
          added_by: string | null
          added_by_name: string | null
          aid_id: string
          created_at: string
          data: string
          id: string
          name: string
          organization_id: string
        }
        Insert: {
          added_by?: string | null
          added_by_name?: string | null
          aid_id: string
          created_at?: string
          data: string
          id?: string
          name: string
          organization_id: string
        }
        Update: {
          added_by?: string | null
          added_by_name?: string | null
          aid_id?: string
          created_at?: string
          data?: string
          id?: string
          name?: string
          organization_id?: string
        }
        Relationships: []
      }
      social_aid_changes: {
        Row: {
          aid_id: string
          changed_by: string | null
          changed_by_name: string | null
          created_at: string
          field: string
          id: string
          new_value: string | null
          old_value: string | null
          organization_id: string
        }
        Insert: {
          aid_id: string
          changed_by?: string | null
          changed_by_name?: string | null
          created_at?: string
          field: string
          id?: string
          new_value?: string | null
          old_value?: string | null
          organization_id: string
        }
        Update: {
          aid_id?: string
          changed_by?: string | null
          changed_by_name?: string | null
          created_at?: string
          field?: string
          id?: string
          new_value?: string | null
          old_value?: string | null
          organization_id?: string
        }
        Relationships: []
      }
      social_commitments: {
        Row: {
          created_at: string
          id: string
          in_person: boolean
          organization_id: string
          person_id: string
          recorded_by: string | null
          recorded_by_name: string | null
          signed_on: string
        }
        Insert: {
          created_at?: string
          id?: string
          in_person: boolean
          organization_id: string
          person_id: string
          recorded_by?: string | null
          recorded_by_name?: string | null
          signed_on?: string
        }
        Update: {
          created_at?: string
          id?: string
          in_person?: boolean
          organization_id?: string
          person_id?: string
          recorded_by?: string | null
          recorded_by_name?: string | null
          signed_on?: string
        }
        Relationships: []
      }
      evangelism_steps: {
        Row: {
          by_name: string | null
          by_profile: string | null
          created_at: string
          done_on: string
          id: string
          organization_id: string
          response_id: string
          step: string
        }
        Insert: {
          by_name?: string | null
          by_profile?: string | null
          created_at?: string
          done_on: string
          id?: string
          organization_id: string
          response_id: string
          step: string
        }
        Update: {
          by_name?: string | null
          by_profile?: string | null
          created_at?: string
          done_on?: string
          id?: string
          organization_id?: string
          response_id?: string
          step?: string
        }
        Relationships: []
      }
      evangelism_team: {
        Row: {
          active: boolean
          branch_id: string
          created_at: string
          created_by: string | null
          id: string
          name: string
          organization_id: string
          person_id: string | null
          phone: string | null
          role: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          active?: boolean
          branch_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          organization_id: string
          person_id?: string | null
          phone?: string | null
          role: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          active?: boolean
          branch_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          organization_id?: string
          person_id?: string | null
          phone?: string | null
          role?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      evangelism_budget_lines: {
        Row: {
          id: string
          line: string
          organization_id: string
          planned_usd: number
          updated_at: string
          updated_by: string | null
          year: number
        }
        Insert: {
          id?: string
          line: string
          organization_id: string
          planned_usd?: number
          updated_at?: string
          updated_by?: string | null
          year: number
        }
        Update: {
          id?: string
          line?: string
          organization_id?: string
          planned_usd?: number
          updated_at?: string
          updated_by?: string | null
          year?: number
        }
        Relationships: []
      }
      social_assessments: {
        Row: {
          assessed_by: string | null
          assessed_by_name: string | null
          case_id: string
          created_at: string
          id: string
          level: string
          notes: string | null
          organization_id: string
          scores: number[]
          total: number
          visited_on: string | null
          visitors: string | null
        }
        Insert: {
          assessed_by?: string | null
          assessed_by_name?: string | null
          case_id: string
          created_at?: string
          id?: string
          level?: string
          notes?: string | null
          organization_id: string
          scores: number[]
          total?: number
          visited_on?: string | null
          visitors?: string | null
        }
        Update: {
          assessed_by?: string | null
          assessed_by_name?: string | null
          case_id?: string
          created_at?: string
          id?: string
          level?: string
          notes?: string | null
          organization_id?: string
          scores?: number[]
          total?: number
          visited_on?: string | null
          visitors?: string | null
        }
        Relationships: []
      }
      social_case_events: {
        Row: {
          action: string
          actor: string | null
          actor_name: string | null
          case_id: string
          created_at: string
          id: string
          note: string | null
          organization_id: string
        }
        Insert: {
          action: string
          actor?: string | null
          actor_name?: string | null
          case_id: string
          created_at?: string
          id?: string
          note?: string | null
          organization_id: string
        }
        Update: {
          action?: string
          actor?: string | null
          actor_name?: string | null
          case_id?: string
          created_at?: string
          id?: string
          note?: string | null
          organization_id?: string
        }
        Relationships: []
      }
      social_followups: {
        Row: {
          case_id: string
          created_at: string
          created_by: string | null
          done_by_name: string | null
          done_on: string | null
          due_on: string
          id: string
          note: string | null
          organization_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          case_id: string
          created_at?: string
          created_by?: string | null
          done_by_name?: string | null
          done_on?: string | null
          due_on: string
          id?: string
          note?: string | null
          organization_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          case_id?: string
          created_at?: string
          created_by?: string | null
          done_by_name?: string | null
          done_on?: string | null
          due_on?: string
          id?: string
          note?: string | null
          organization_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      social_budgets: {
        Row: {
          created_at: string
          created_by: string | null
          envelopes: Json
          id: string
          organization_id: string
          rate: number | null
          source: string | null
          total_usd: number
          updated_at: string
          updated_by: string | null
          year: number
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          envelopes?: Json
          id?: string
          organization_id: string
          rate?: number | null
          source?: string | null
          total_usd?: number
          updated_at?: string
          updated_by?: string | null
          year: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          envelopes?: Json
          id?: string
          organization_id?: string
          rate?: number | null
          source?: string | null
          total_usd?: number
          updated_at?: string
          updated_by?: string | null
          year?: number
        }
        Relationships: []
      }
      social_recurring: {
        Row: {
          beneficiary_ids: string[]
          amount: number
          created_at: string
          created_by: string | null
          currency: string
          day: number
          heading: string
          id: string
          label: string
          months: number[]
          organization_id: string
          updated_at: string
          updated_by: string | null
          year: number
        }
        Insert: {
          beneficiary_ids?: string[]
          amount: number
          created_at?: string
          created_by?: string | null
          currency: string
          day?: number
          heading: string
          id?: string
          label: string
          months: number[]
          organization_id: string
          updated_at?: string
          updated_by?: string | null
          year: number
        }
        Update: {
          beneficiary_ids?: string[]
          amount?: number
          created_at?: string
          created_by?: string | null
          currency?: string
          day?: number
          heading?: string
          id?: string
          label?: string
          months?: number[]
          organization_id?: string
          updated_at?: string
          updated_by?: string | null
          year?: number
        }
        Relationships: []
      }
      social_aids: {
        Row: {
          decision: string
          requested_amount: number | null
          comment: string | null
          paid_to: string | null
          acknowledged: boolean
          due_on: string | null
          amount: number | null
          beneficiary_id: string | null
          case_id: string | null
          cosigned_at: string | null
          cosigned_by: string | null
          cosigned_by_name: string | null
          created_at: string
          created_by: string | null
          currency: string | null
          decided_at: string | null
          decided_by: string | null
          decided_by_name: string | null
          description: string
          fin_entry_id: string | null
          heading: string
          id: string
          kind: string
          mode: string | null
          needs_pastor: boolean
          number: string
          organization_id: string
          paid_by: string | null
          paid_by_name: string | null
          paid_on: string | null
          pastor_at: string | null
          pastor_by: string | null
          pastor_by_name: string | null
          pastor_note: string | null
          receipt: string | null
          recurring_id: string | null
          status: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          decision?: string
          requested_amount?: number | null
          comment?: string | null
          paid_to?: string | null
          acknowledged?: boolean
          due_on?: string | null
          amount?: number | null
          beneficiary_id?: string | null
          case_id?: string | null
          cosigned_at?: string | null
          cosigned_by?: string | null
          cosigned_by_name?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string | null
          decided_at?: string | null
          decided_by?: string | null
          decided_by_name?: string | null
          description: string
          fin_entry_id?: string | null
          heading: string
          id?: string
          kind?: string
          mode?: string | null
          needs_pastor?: boolean
          number: string
          organization_id: string
          paid_by?: string | null
          paid_by_name?: string | null
          paid_on?: string | null
          pastor_at?: string | null
          pastor_by?: string | null
          pastor_by_name?: string | null
          pastor_note?: string | null
          receipt?: string | null
          recurring_id?: string | null
          status: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          decision?: string
          requested_amount?: number | null
          comment?: string | null
          paid_to?: string | null
          acknowledged?: boolean
          due_on?: string | null
          amount?: number | null
          beneficiary_id?: string | null
          case_id?: string | null
          cosigned_at?: string | null
          cosigned_by?: string | null
          cosigned_by_name?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string | null
          decided_at?: string | null
          decided_by?: string | null
          decided_by_name?: string | null
          description?: string
          fin_entry_id?: string | null
          heading?: string
          id?: string
          kind?: string
          mode?: string | null
          needs_pastor?: boolean
          number?: string
          organization_id?: string
          paid_by?: string | null
          paid_by_name?: string | null
          paid_on?: string | null
          pastor_at?: string | null
          pastor_by?: string | null
          pastor_by_name?: string | null
          pastor_note?: string | null
          receipt?: string | null
          recurring_id?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      social_register_entries: {
        Row: {
          criteria: number[]
          reviewed_on: string | null
          reviewed_by_name: string | null
          beneficiary_id: string
          created_at: string
          created_by: string | null
          ended_on: string | null
          exit_reason: string | null
          id: string
          notes: string | null
          organization_id: string
          register: string
          review_on: string | null
          started_on: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          criteria?: number[]
          reviewed_on?: string | null
          reviewed_by_name?: string | null
          beneficiary_id: string
          created_at?: string
          created_by?: string | null
          ended_on?: string | null
          exit_reason?: string | null
          id?: string
          notes?: string | null
          organization_id: string
          register: string
          review_on?: string | null
          started_on?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          criteria?: number[]
          reviewed_on?: string | null
          reviewed_by_name?: string | null
          beneficiary_id?: string
          created_at?: string
          created_by?: string | null
          ended_on?: string | null
          exit_reason?: string | null
          id?: string
          notes?: string | null
          organization_id?: string
          register?: string
          review_on?: string | null
          started_on?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      social_stock_items: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          name: string
          organization_id: string
          unit: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          organization_id: string
          unit?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          organization_id?: string
          unit?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      social_stock_moves: {
        Row: {
          value_amount: number | null
          value_currency: string | null
          wish: string | null
          receipt_given: boolean
          received_with: string | null
          household: string | null
          batch: string | null
          expires_on: string | null
          acknowledged: boolean
          beneficiary_id: string | null
          case_id: string | null
          created_at: string
          created_by: string | null
          direction: string
          donor: string | null
          id: string
          item_id: string
          moved_on: string
          note: string | null
          organization_id: string
          quantity: number
          recorded_by_name: string | null
        }
        Insert: {
          value_amount?: number | null
          value_currency?: string | null
          wish?: string | null
          receipt_given?: boolean
          received_with?: string | null
          household?: string | null
          batch?: string | null
          expires_on?: string | null
          acknowledged?: boolean
          beneficiary_id?: string | null
          case_id?: string | null
          created_at?: string
          created_by?: string | null
          direction: string
          donor?: string | null
          id?: string
          item_id: string
          moved_on?: string
          note?: string | null
          organization_id: string
          quantity: number
          recorded_by_name?: string | null
        }
        Update: {
          value_amount?: number | null
          value_currency?: string | null
          wish?: string | null
          receipt_given?: boolean
          received_with?: string | null
          household?: string | null
          batch?: string | null
          expires_on?: string | null
          acknowledged?: boolean
          beneficiary_id?: string | null
          case_id?: string | null
          created_at?: string
          created_by?: string | null
          direction?: string
          donor?: string | null
          id?: string
          item_id?: string
          moved_on?: string
          note?: string | null
          organization_id?: string
          quantity?: number
          recorded_by_name?: string | null
        }
        Relationships: []
      }
      evangelism_settings: {
        Row: {
          created_at: string
          created_by: string | null
          first_contact_days: number
          organization_id: string
          retention_months: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          first_contact_days?: number
          organization_id: string
          retention_months?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          first_contact_days?: number
          organization_id?: string
          retention_months?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      evangelism_strategies: {
        Row: {
          budget_usd: number | null
          created_at: string
          created_by: string | null
          evaluation: string | null
          id: string
          objectives: string | null
          organization_id: string
          status: string
          target_followed: number | null
          target_reached: number | null
          target_responses: number | null
          title: string
          updated_at: string
          updated_by: string | null
          vision: string | null
          year: number
        }
        Insert: {
          budget_usd?: number | null
          created_at?: string
          created_by?: string | null
          evaluation?: string | null
          id?: string
          objectives?: string | null
          organization_id: string
          status?: string
          target_followed?: number | null
          target_reached?: number | null
          target_responses?: number | null
          title: string
          updated_at?: string
          updated_by?: string | null
          vision?: string | null
          year: number
        }
        Update: {
          budget_usd?: number | null
          created_at?: string
          created_by?: string | null
          evaluation?: string | null
          id?: string
          objectives?: string | null
          organization_id?: string
          status?: string
          target_followed?: number | null
          target_reached?: number | null
          target_responses?: number | null
          title?: string
          updated_at?: string
          updated_by?: string | null
          vision?: string | null
          year?: number
        }
        Relationships: []
      }
      evangelism_plans: {
        Row: {
          branch_id: string | null
          budget_usd: number | null
          created_at: string
          created_by: string | null
          id: string
          objectives: string | null
          organization_id: string
          owner_person_id: string | null
          period: string
          status: string
          strategy_id: string
          target_reached: number | null
          target_responses: number | null
          title: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          branch_id?: string | null
          budget_usd?: number | null
          created_at?: string
          created_by?: string | null
          id?: string
          objectives?: string | null
          organization_id: string
          owner_person_id?: string | null
          period: string
          status?: string
          strategy_id: string
          target_reached?: number | null
          target_responses?: number | null
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          branch_id?: string | null
          budget_usd?: number | null
          created_at?: string
          created_by?: string | null
          id?: string
          objectives?: string | null
          organization_id?: string
          owner_person_id?: string | null
          period?: string
          status?: string
          strategy_id?: string
          target_reached?: number | null
          target_responses?: number | null
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      evangelism_campaigns: {
        Row: {
          online_form: boolean
          public_code: string | null
          bible_refs: string | null
          branch_id: string
          budget_usd: number | null
          category: string
          coordinator_person_id: string | null
          created_at: string
          created_by: string | null
          description: string | null
          ends_on: string
          evaluation: string | null
          id: string
          location: string | null
          logistics: string | null
          minors_involved: boolean
          organization_id: string
          pastor_person_id: string | null
          plan_id: string | null
          prayer_programme: string | null
          safeguarding_note: string | null
          starts_on: string
          status: string
          target_community: string | null
          theme: string | null
          title: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          online_form?: boolean
          public_code?: string | null
          bible_refs?: string | null
          branch_id: string
          budget_usd?: number | null
          category: string
          coordinator_person_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          ends_on: string
          evaluation?: string | null
          id?: string
          location?: string | null
          logistics?: string | null
          minors_involved?: boolean
          organization_id: string
          pastor_person_id?: string | null
          plan_id?: string | null
          prayer_programme?: string | null
          safeguarding_note?: string | null
          starts_on: string
          status?: string
          target_community?: string | null
          theme?: string | null
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          online_form?: boolean
          public_code?: string | null
          bible_refs?: string | null
          branch_id?: string
          budget_usd?: number | null
          category?: string
          coordinator_person_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          ends_on?: string
          evaluation?: string | null
          id?: string
          location?: string | null
          logistics?: string | null
          minors_involved?: boolean
          organization_id?: string
          pastor_person_id?: string | null
          plan_id?: string | null
          prayer_programme?: string | null
          safeguarding_note?: string | null
          starts_on?: string
          status?: string
          target_community?: string | null
          theme?: string | null
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      campaign_locations: {
        Row: {
          area: string | null
          campaign_id: string
          created_at: string
          created_by: string | null
          id: string
          name: string
          notes: string | null
          organization_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          area?: string | null
          campaign_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          notes?: string | null
          organization_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          area?: string | null
          campaign_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          notes?: string | null
          organization_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      evangelism_assignments: {
        Row: {
          campaign_id: string
          created_at: string
          created_by: string | null
          id: string
          is_leader: boolean
          location_id: string | null
          ministry_id: string | null
          on_date: string | null
          organization_id: string
          person_id: string | null
          responsibility: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          campaign_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_leader?: boolean
          location_id?: string | null
          ministry_id?: string | null
          on_date?: string | null
          organization_id: string
          person_id?: string | null
          responsibility?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          campaign_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_leader?: boolean
          location_id?: string | null
          ministry_id?: string | null
          on_date?: string | null
          organization_id?: string
          person_id?: string | null
          responsibility?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      outreach_activities: {
        Row: {
          reconciliations: number
          tracts: number
          bibles: number
          testimony: string | null
          cost: number | null
          cost_currency: string
          activity_on: string
          campaign_id: string
          client_ref: string
          created_at: string
          decisions: number
          id: string
          info_requests: number
          location_id: string | null
          needs_pastor: boolean
          notes: string | null
          organization_id: string
          people_reached: number
          prayers: number
          reported_by: string | null
          reported_by_name: string | null
          team_present: number | null
        }
        Insert: {
          reconciliations?: number
          tracts?: number
          bibles?: number
          testimony?: string | null
          cost?: number | null
          cost_currency?: string
          activity_on: string
          campaign_id: string
          client_ref: string
          created_at?: string
          decisions?: number
          id?: string
          info_requests?: number
          location_id?: string | null
          needs_pastor?: boolean
          notes?: string | null
          organization_id: string
          people_reached?: number
          prayers?: number
          reported_by?: string | null
          reported_by_name?: string | null
          team_present?: number | null
        }
        Update: {
          reconciliations?: number
          tracts?: number
          bibles?: number
          testimony?: string | null
          cost?: number | null
          cost_currency?: string
          activity_on?: string
          campaign_id?: string
          client_ref?: string
          created_at?: string
          decisions?: number
          id?: string
          info_requests?: number
          location_id?: string | null
          needs_pastor?: boolean
          notes?: string | null
          organization_id?: string
          people_reached?: number
          prayers?: number
          reported_by?: string | null
          reported_by_name?: string | null
          team_present?: number | null
        }
        Relationships: []
      }
      gospel_responses: {
        Row: {
          needs: string | null
          sex: string | null
          age_group: string | null
          source: string
          referral_source: string | null
          activity_id: string | null
          age_band: string
          anonymised_at: string | null
          branch_id: string
          campaign_id: string | null
          channel: string | null
          client_ref: string
          connected_branch_id: string | null
          consent_at: string | null
          consent_follow_up: boolean
          consent_withdrawn_at: string | null
          created_at: string
          created_by: string | null
          due_on: string | null
          email: string | null
          follow_up_status: string | null
          full_name: string | null
          guardian_consent: boolean
          id: string
          language: string | null
          organization_id: string
          person_id: string | null
          phone: string | null
          place: string | null
          prayer_request: string | null
          recorded_by: string | null
          recorded_by_name: string | null
          reference: string
          requests: string[]
          responded_on: string
          updated_at: string
          updated_by: string | null
          worker_person_id: string | null
        }
        Insert: {
          needs?: string | null
          sex?: string | null
          age_group?: string | null
          source?: string
          referral_source?: string | null
          activity_id?: string | null
          age_band?: string
          anonymised_at?: string | null
          branch_id: string
          campaign_id?: string | null
          channel?: string | null
          client_ref: string
          connected_branch_id?: string | null
          consent_at?: string | null
          consent_follow_up?: boolean
          consent_withdrawn_at?: string | null
          created_at?: string
          created_by?: string | null
          due_on?: string | null
          email?: string | null
          follow_up_status?: string | null
          full_name?: string | null
          guardian_consent?: boolean
          id?: string
          language?: string | null
          organization_id: string
          person_id?: string | null
          phone?: string | null
          place?: string | null
          prayer_request?: string | null
          recorded_by?: string | null
          recorded_by_name?: string | null
          reference?: string
          requests: string[]
          responded_on?: string
          updated_at?: string
          updated_by?: string | null
          worker_person_id?: string | null
        }
        Update: {
          needs?: string | null
          sex?: string | null
          age_group?: string | null
          source?: string
          referral_source?: string | null
          activity_id?: string | null
          age_band?: string
          anonymised_at?: string | null
          branch_id?: string
          campaign_id?: string | null
          channel?: string | null
          client_ref?: string
          connected_branch_id?: string | null
          consent_at?: string | null
          consent_follow_up?: boolean
          consent_withdrawn_at?: string | null
          created_at?: string
          created_by?: string | null
          due_on?: string | null
          email?: string | null
          follow_up_status?: string | null
          full_name?: string | null
          guardian_consent?: boolean
          id?: string
          language?: string | null
          organization_id?: string
          person_id?: string | null
          phone?: string | null
          place?: string | null
          prayer_request?: string | null
          recorded_by?: string | null
          recorded_by_name?: string | null
          reference?: string
          requests?: string[]
          responded_on?: string
          updated_at?: string
          updated_by?: string | null
          worker_person_id?: string | null
        }
        Relationships: []
      }
      follow_up_interactions: {
        Row: {
          by_name: string | null
          by_profile: string | null
          created_at: string
          happened_on: string
          id: string
          kind: string
          next_on: string | null
          notes: string | null
          organization_id: string
          outcome: string
          response_id: string
        }
        Insert: {
          by_name?: string | null
          by_profile?: string | null
          created_at?: string
          happened_on?: string
          id?: string
          kind: string
          next_on?: string | null
          notes?: string | null
          organization_id: string
          outcome: string
          response_id: string
        }
        Update: {
          by_name?: string | null
          by_profile?: string | null
          created_at?: string
          happened_on?: string
          id?: string
          kind?: string
          next_on?: string | null
          notes?: string | null
          organization_id?: string
          outcome?: string
          response_id?: string
        }
        Relationships: []
      }
      discipleship_referrals: {
        Row: {
          by_name: string | null
          consent_confirmed: boolean
          created_at: string
          created_by: string | null
          id: string
          mentor_person_id: string | null
          organization_id: string
          response_id: string
          status: string
          target: string
          target_label: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          by_name?: string | null
          consent_confirmed: boolean
          created_at?: string
          created_by?: string | null
          id?: string
          mentor_person_id?: string | null
          organization_id: string
          response_id: string
          status?: string
          target: string
          target_label?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          by_name?: string | null
          consent_confirmed?: boolean
          created_at?: string
          created_by?: string | null
          id?: string
          mentor_person_id?: string | null
          organization_id?: string
          response_id?: string
          status?: string
          target?: string
          target_label?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      mission_partners: {
        Row: {
          active: boolean
          city: string | null
          contact_name: string | null
          country: string | null
          created_at: string
          created_by: string | null
          email: string | null
          id: string
          kind: string
          name: string
          notes: string | null
          organization_id: string
          phone: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          active?: boolean
          city?: string | null
          contact_name?: string | null
          country?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          id?: string
          kind?: string
          name: string
          notes?: string | null
          organization_id: string
          phone?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          active?: boolean
          city?: string | null
          contact_name?: string | null
          country?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          id?: string
          kind?: string
          name?: string
          notes?: string | null
          organization_id?: string
          phone?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      mission_projects: {
        Row: {
          accommodation: string | null
          activities_plan: string | null
          branch_id: string
          budget_usd: number | null
          created_at: string
          created_by: string | null
          destination: string
          emergency_plan: string | null
          ends_on: string
          equipment: string | null
          evaluation: string | null
          host_partner_id: string | null
          id: string
          leader_person_id: string | null
          minors_involved: boolean
          organization_id: string
          purpose: string | null
          safeguarding_note: string | null
          scope: string
          starts_on: string
          status: string
          title: string
          travel: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          accommodation?: string | null
          activities_plan?: string | null
          branch_id: string
          budget_usd?: number | null
          created_at?: string
          created_by?: string | null
          destination: string
          emergency_plan?: string | null
          ends_on: string
          equipment?: string | null
          evaluation?: string | null
          host_partner_id?: string | null
          id?: string
          leader_person_id?: string | null
          minors_involved?: boolean
          organization_id: string
          purpose?: string | null
          safeguarding_note?: string | null
          scope: string
          starts_on: string
          status?: string
          title: string
          travel?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          accommodation?: string | null
          activities_plan?: string | null
          branch_id?: string
          budget_usd?: number | null
          created_at?: string
          created_by?: string | null
          destination?: string
          emergency_plan?: string | null
          ends_on?: string
          equipment?: string | null
          evaluation?: string | null
          host_partner_id?: string | null
          id?: string
          leader_person_id?: string | null
          minors_involved?: boolean
          organization_id?: string
          purpose?: string | null
          safeguarding_note?: string | null
          scope?: string
          starts_on?: string
          status?: string
          title?: string
          travel?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      mission_participants: {
        Row: {
          confirmed: boolean
          created_at: string
          created_by: string | null
          emergency_contact: string | null
          guardian_consent: boolean
          guardian_name: string | null
          id: string
          is_minor: boolean
          mission_id: string
          notes: string | null
          organization_id: string
          person_id: string
          role: string
          safeguarding_checked: boolean
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          confirmed?: boolean
          created_at?: string
          created_by?: string | null
          emergency_contact?: string | null
          guardian_consent?: boolean
          guardian_name?: string | null
          id?: string
          is_minor?: boolean
          mission_id: string
          notes?: string | null
          organization_id: string
          person_id: string
          role?: string
          safeguarding_checked?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          confirmed?: boolean
          created_at?: string
          created_by?: string | null
          emergency_contact?: string | null
          guardian_consent?: boolean
          guardian_name?: string | null
          id?: string
          is_minor?: boolean
          mission_id?: string
          notes?: string | null
          organization_id?: string
          person_id?: string
          role?: string
          safeguarding_checked?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      mission_reports: {
        Row: {
          by_name: string | null
          challenges: string | null
          created_at: string
          created_by: string | null
          expenditure_usd: number | null
          id: string
          kind: string
          mission_id: string
          organization_id: string
          people_reached: number | null
          report_on: string
          summary: string
        }
        Insert: {
          by_name?: string | null
          challenges?: string | null
          created_at?: string
          created_by?: string | null
          expenditure_usd?: number | null
          id?: string
          kind: string
          mission_id: string
          organization_id: string
          people_reached?: number | null
          report_on: string
          summary: string
        }
        Update: {
          by_name?: string | null
          challenges?: string | null
          created_at?: string
          created_by?: string | null
          expenditure_usd?: number | null
          id?: string
          kind?: string
          mission_id?: string
          organization_id?: string
          people_reached?: number | null
          report_on?: string
          summary?: string
        }
        Relationships: []
      }
      prayer_campaigns: {
        Row: {
          branch_id: string | null
          campaign_id: string | null
          created_at: string
          created_by: string | null
          ends_on: string
          id: string
          meeting_place: string | null
          mission_id: string | null
          organization_id: string
          prayer_points: string | null
          schedule: string | null
          starts_on: string
          status: string
          team_ministry_id: string | null
          title: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          branch_id?: string | null
          campaign_id?: string | null
          created_at?: string
          created_by?: string | null
          ends_on: string
          id?: string
          meeting_place?: string | null
          mission_id?: string | null
          organization_id: string
          prayer_points?: string | null
          schedule?: string | null
          starts_on: string
          status?: string
          team_ministry_id?: string | null
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          branch_id?: string | null
          campaign_id?: string | null
          created_at?: string
          created_by?: string | null
          ends_on?: string
          id?: string
          meeting_place?: string | null
          mission_id?: string | null
          organization_id?: string
          prayer_points?: string | null
          schedule?: string | null
          starts_on?: string
          status?: string
          team_ministry_id?: string | null
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      prayer_commitments: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          organization_id: string
          person_id: string
          prayed: boolean
          prayer_campaign_id: string
          slot_label: string
          slot_on: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          organization_id: string
          person_id: string
          prayed?: boolean
          prayer_campaign_id: string
          slot_label?: string
          slot_on: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          organization_id?: string
          person_id?: string
          prayed?: boolean
          prayer_campaign_id?: string
          slot_label?: string
          slot_on?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      evangelism_resources: {
        Row: {
          active: boolean
          campaign_id: string | null
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          kind: string
          language: string | null
          organization_id: string
          title: string
          updated_at: string
          updated_by: string | null
          url: string
        }
        Insert: {
          active?: boolean
          campaign_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          kind: string
          language?: string | null
          organization_id: string
          title: string
          updated_at?: string
          updated_by?: string | null
          url: string
        }
        Update: {
          active?: boolean
          campaign_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          kind?: string
          language?: string | null
          organization_id?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
          url?: string
        }
        Relationships: []
      }

      hr_settings: {
        Row: {
          contract_alert_days: number
          created_at: string
          created_by: string | null
          organization_id: string
          payroll_check_note: string | null
          payroll_checked_by: string | null
          payroll_checked_on: string | null
          payroll_enabled: boolean
          updated_at: string
          updated_by: string | null
          work_saturday: boolean
        }
        Insert: {
          contract_alert_days?: number
          created_at?: string
          created_by?: string | null
          organization_id: string
          payroll_check_note?: string | null
          payroll_checked_by?: string | null
          payroll_checked_on?: string | null
          payroll_enabled?: boolean
          updated_at?: string
          updated_by?: string | null
          work_saturday?: boolean
        }
        Update: {
          contract_alert_days?: number
          created_at?: string
          created_by?: string | null
          organization_id?: string
          payroll_check_note?: string | null
          payroll_checked_by?: string | null
          payroll_checked_on?: string | null
          payroll_enabled?: boolean
          updated_at?: string
          updated_by?: string | null
          work_saturday?: boolean
        }
        Relationships: []
      }
      hr_holidays: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          name: string
          on_date: string
          organization_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          on_date: string
          organization_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          on_date?: string
          organization_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      hr_departments: {
        Row: {
          active: boolean
          branch_id: string | null
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          ministry_id: string | null
          name: string
          organization_id: string
          parent_id: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          active?: boolean
          branch_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          ministry_id?: string | null
          name: string
          organization_id: string
          parent_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          active?: boolean
          branch_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          ministry_id?: string | null
          name?: string
          organization_id?: string
          parent_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      hr_positions: {
        Row: {
          active: boolean
          created_at: string
          created_by: string | null
          department_id: string
          headcount: number
          id: string
          is_leadership: boolean
          job_description: string | null
          organization_id: string
          reports_to_position_id: string | null
          title: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          department_id: string
          headcount?: number
          id?: string
          is_leadership?: boolean
          job_description?: string | null
          organization_id: string
          reports_to_position_id?: string | null
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          department_id?: string
          headcount?: number
          id?: string
          is_leadership?: boolean
          job_description?: string | null
          organization_id?: string
          reports_to_position_id?: string | null
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      hr_employees: {
        Row: {
          address: string | null
          branch_id: string
          category: string
          created_at: string
          created_by: string | null
          department_id: string | null
          email: string | null
          employee_number: string
          end_date: string | null
          end_reason: string | null
          first_name: string
          id: string
          last_name: string
          organization_id: string
          other_names: string | null
          person_id: string | null
          phone: string | null
          photo_document_id: string | null
          position_id: string | null
          profile_id: string | null
          start_date: string
          status: string
          supervisor_employee_id: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          address?: string | null
          branch_id: string
          category: string
          created_at?: string
          created_by?: string | null
          department_id?: string | null
          email?: string | null
          employee_number?: string
          end_date?: string | null
          end_reason?: string | null
          first_name: string
          id?: string
          last_name: string
          organization_id: string
          other_names?: string | null
          person_id?: string | null
          phone?: string | null
          photo_document_id?: string | null
          position_id?: string | null
          profile_id?: string | null
          start_date: string
          status?: string
          supervisor_employee_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          address?: string | null
          branch_id?: string
          category?: string
          created_at?: string
          created_by?: string | null
          department_id?: string | null
          email?: string | null
          employee_number?: string
          end_date?: string | null
          end_reason?: string | null
          first_name?: string
          id?: string
          last_name?: string
          organization_id?: string
          other_names?: string | null
          person_id?: string | null
          phone?: string | null
          photo_document_id?: string | null
          position_id?: string | null
          profile_id?: string | null
          start_date?: string
          status?: string
          supervisor_employee_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      hr_emergency_contacts: {
        Row: {
          created_at: string
          created_by: string | null
          employee_id: string
          id: string
          name: string
          organization_id: string
          phone: string
          priority: number
          relationship: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          employee_id: string
          id?: string
          name: string
          organization_id: string
          phone: string
          priority?: number
          relationship?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          employee_id?: string
          id?: string
          name?: string
          organization_id?: string
          phone?: string
          priority?: number
          relationship?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      hr_position_history: {
        Row: {
          appointment_id: string | null
          branch_id: string
          by_name: string | null
          created_at: string
          department_id: string | null
          employee_id: string
          from_date: string
          id: string
          note: string | null
          organization_id: string
          position_id: string | null
          reason: string
          supervisor_employee_id: string | null
          to_date: string | null
        }
        Insert: {
          appointment_id?: string | null
          branch_id: string
          by_name?: string | null
          created_at?: string
          department_id?: string | null
          employee_id: string
          from_date: string
          id?: string
          note?: string | null
          organization_id: string
          position_id?: string | null
          reason: string
          supervisor_employee_id?: string | null
          to_date?: string | null
        }
        Update: {
          appointment_id?: string | null
          branch_id?: string
          by_name?: string | null
          created_at?: string
          department_id?: string | null
          employee_id?: string
          from_date?: string
          id?: string
          note?: string | null
          organization_id?: string
          position_id?: string | null
          reason?: string
          supervisor_employee_id?: string | null
          to_date?: string | null
        }
        Relationships: []
      }
      hr_vacancies: {
        Row: {
          branch_id: string
          closes_on: string | null
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          openings: number
          organization_id: string
          position_id: string
          requirements: string | null
          status: string
          title: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          branch_id: string
          closes_on?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          openings?: number
          organization_id: string
          position_id: string
          requirements?: string | null
          status?: string
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          branch_id?: string
          closes_on?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          openings?: number
          organization_id?: string
          position_id?: string
          requirements?: string | null
          status?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      hr_candidates: {
        Row: {
          applied_on: string
          created_at: string
          created_by: string | null
          email: string | null
          full_name: string
          id: string
          notes: string | null
          organization_id: string
          person_id: string | null
          phone: string | null
          source: string | null
          status: string
          updated_at: string
          updated_by: string | null
          vacancy_id: string
        }
        Insert: {
          applied_on?: string
          created_at?: string
          created_by?: string | null
          email?: string | null
          full_name: string
          id?: string
          notes?: string | null
          organization_id: string
          person_id?: string | null
          phone?: string | null
          source?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
          vacancy_id: string
        }
        Update: {
          applied_on?: string
          created_at?: string
          created_by?: string | null
          email?: string | null
          full_name?: string
          id?: string
          notes?: string | null
          organization_id?: string
          person_id?: string | null
          phone?: string | null
          source?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
          vacancy_id?: string
        }
        Relationships: []
      }
      hr_interviews: {
        Row: {
          candidate_id: string
          created_at: string
          created_by: string | null
          evaluated_by: string | null
          id: string
          notes: string | null
          organization_id: string
          panel: string | null
          place: string | null
          recommendation: string | null
          scheduled_at: string
          score: number | null
          status: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          candidate_id: string
          created_at?: string
          created_by?: string | null
          evaluated_by?: string | null
          id?: string
          notes?: string | null
          organization_id: string
          panel?: string | null
          place?: string | null
          recommendation?: string | null
          scheduled_at: string
          score?: number | null
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          candidate_id?: string
          created_at?: string
          created_by?: string | null
          evaluated_by?: string | null
          id?: string
          notes?: string | null
          organization_id?: string
          panel?: string | null
          place?: string | null
          recommendation?: string | null
          scheduled_at?: string
          score?: number | null
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      hr_appointments: {
        Row: {
          branch_id: string
          candidate_id: string | null
          category: string | null
          created_at: string
          created_by: string | null
          decided_at: string | null
          decided_by: string | null
          decided_by_name: string | null
          decision_note: string | null
          employee_id: string | null
          id: string
          justification: string
          kind: string
          organization_id: string
          position_id: string
          proposed_by: string | null
          proposed_by_name: string | null
          result_employee_id: string | null
          starts_on: string
          status: string
          supervisor_employee_id: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          branch_id: string
          candidate_id?: string | null
          category?: string | null
          created_at?: string
          created_by?: string | null
          decided_at?: string | null
          decided_by?: string | null
          decided_by_name?: string | null
          decision_note?: string | null
          employee_id?: string | null
          id?: string
          justification: string
          kind: string
          organization_id: string
          position_id: string
          proposed_by?: string | null
          proposed_by_name?: string | null
          result_employee_id?: string | null
          starts_on: string
          status?: string
          supervisor_employee_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          branch_id?: string
          candidate_id?: string | null
          category?: string | null
          created_at?: string
          created_by?: string | null
          decided_at?: string | null
          decided_by?: string | null
          decided_by_name?: string | null
          decision_note?: string | null
          employee_id?: string | null
          id?: string
          justification?: string
          kind?: string
          organization_id?: string
          position_id?: string
          proposed_by?: string | null
          proposed_by_name?: string | null
          result_employee_id?: string | null
          starts_on?: string
          status?: string
          supervisor_employee_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      hr_contracts: {
        Row: {
          created_at: string
          created_by: string | null
          employee_id: string
          ends_on: string | null
          hours_per_week: number | null
          id: string
          kind: string
          notes: string | null
          notice_days: number | null
          organization_id: string
          probation_ends_on: string | null
          reference: string
          renewed_from_id: string | null
          signed_on: string | null
          starts_on: string
          status: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          employee_id: string
          ends_on?: string | null
          hours_per_week?: number | null
          id?: string
          kind: string
          notes?: string | null
          notice_days?: number | null
          organization_id: string
          probation_ends_on?: string | null
          reference: string
          renewed_from_id?: string | null
          signed_on?: string | null
          starts_on: string
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          employee_id?: string
          ends_on?: string | null
          hours_per_week?: number | null
          id?: string
          kind?: string
          notes?: string | null
          notice_days?: number | null
          organization_id?: string
          probation_ends_on?: string | null
          reference?: string
          renewed_from_id?: string | null
          signed_on?: string | null
          starts_on?: string
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      hr_documents: {
        Row: {
          candidate_id: string | null
          category: string
          confidentiality: string
          contract_id: string | null
          created_at: string
          created_by: string | null
          employee_id: string | null
          expires_on: string | null
          file_name: string
          id: string
          mime_type: string
          organization_id: string
          size_bytes: number | null
          storage_path: string
          title: string
          updated_at: string
          updated_by: string | null
          uploaded_by_name: string | null
          visible_to_employee: boolean
        }
        Insert: {
          candidate_id?: string | null
          category: string
          confidentiality?: string
          contract_id?: string | null
          created_at?: string
          created_by?: string | null
          employee_id?: string | null
          expires_on?: string | null
          file_name: string
          id?: string
          mime_type: string
          organization_id: string
          size_bytes?: number | null
          storage_path?: string
          title: string
          updated_at?: string
          updated_by?: string | null
          uploaded_by_name?: string | null
          visible_to_employee?: boolean
        }
        Update: {
          candidate_id?: string | null
          category?: string
          confidentiality?: string
          contract_id?: string | null
          created_at?: string
          created_by?: string | null
          employee_id?: string | null
          expires_on?: string | null
          file_name?: string
          id?: string
          mime_type?: string
          organization_id?: string
          size_bytes?: number | null
          storage_path?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
          uploaded_by_name?: string | null
          visible_to_employee?: boolean
        }
        Relationships: []
      }
      hr_leave_types: {
        Row: {
          active: boolean
          annual_days: number | null
          code: string
          created_at: string
          created_by: string | null
          id: string
          max_carry_over: number | null
          name: string
          organization_id: string
          paid: boolean
          requires_document: boolean
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          active?: boolean
          annual_days?: number | null
          code: string
          created_at?: string
          created_by?: string | null
          id?: string
          max_carry_over?: number | null
          name: string
          organization_id: string
          paid?: boolean
          requires_document?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          active?: boolean
          annual_days?: number | null
          code?: string
          created_at?: string
          created_by?: string | null
          id?: string
          max_carry_over?: number | null
          name?: string
          organization_id?: string
          paid?: boolean
          requires_document?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      hr_leave_balances: {
        Row: {
          adjustment_days: number
          carried_days: number
          created_at: string
          created_by: string | null
          employee_id: string
          entitled_days: number
          id: string
          leave_type_id: string
          note: string | null
          organization_id: string
          updated_at: string
          updated_by: string | null
          year: number
        }
        Insert: {
          adjustment_days?: number
          carried_days?: number
          created_at?: string
          created_by?: string | null
          employee_id: string
          entitled_days?: number
          id?: string
          leave_type_id: string
          note?: string | null
          organization_id: string
          updated_at?: string
          updated_by?: string | null
          year: number
        }
        Update: {
          adjustment_days?: number
          carried_days?: number
          created_at?: string
          created_by?: string | null
          employee_id?: string
          entitled_days?: number
          id?: string
          leave_type_id?: string
          note?: string | null
          organization_id?: string
          updated_at?: string
          updated_by?: string | null
          year?: number
        }
        Relationships: []
      }
      hr_leave_requests: {
        Row: {
          created_at: string
          created_by: string | null
          days: number
          decision_note: string | null
          employee_id: string
          ends_on: string
          hr_at: string | null
          hr_name: string | null
          id: string
          leave_type_id: string
          organization_id: string
          reason: string | null
          requested_by_name: string | null
          starts_on: string
          status: string
          supervisor_at: string | null
          supervisor_name: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          days?: number
          decision_note?: string | null
          employee_id: string
          ends_on: string
          hr_at?: string | null
          hr_name?: string | null
          id?: string
          leave_type_id: string
          organization_id: string
          reason?: string | null
          requested_by_name?: string | null
          starts_on: string
          status?: string
          supervisor_at?: string | null
          supervisor_name?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          days?: number
          decision_note?: string | null
          employee_id?: string
          ends_on?: string
          hr_at?: string | null
          hr_name?: string | null
          id?: string
          leave_type_id?: string
          organization_id?: string
          reason?: string | null
          requested_by_name?: string | null
          starts_on?: string
          status?: string
          supervisor_at?: string | null
          supervisor_name?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      academy_settings: {
        Row: {
          applications_open: boolean
          certificate_prefix: string
          certificate_requires_payment: boolean
          created_at: string
          created_by: string | null
          default_pass_mark: number
          finance_account_id: string | null
          grade_bands: Json
          organization_id: string
          student_prefix: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          applications_open?: boolean
          certificate_prefix?: string
          certificate_requires_payment?: boolean
          created_at?: string
          created_by?: string | null
          default_pass_mark?: number
          finance_account_id?: string | null
          grade_bands?: Json
          organization_id: string
          student_prefix?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          applications_open?: boolean
          certificate_prefix?: string
          certificate_requires_payment?: boolean
          created_at?: string
          created_by?: string | null
          default_pass_mark?: number
          finance_account_id?: string | null
          grade_bands?: Json
          organization_id?: string
          student_prefix?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      academy_signatories: {
        Row: {
          active: boolean
          created_at: string
          created_by: string | null
          id: string
          name: string
          organization_id: string
          signature_path: string | null
          sort_order: number
          title: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          organization_id: string
          signature_path?: string | null
          sort_order?: number
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          organization_id?: string
          signature_path?: string | null
          sort_order?: number
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      academy_schools: {
        Row: {
          active: boolean
          code: string
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          name: string
          organization_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          active?: boolean
          code: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          name: string
          organization_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          active?: boolean
          code?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          name?: string
          organization_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      academy_programmes: {
        Row: {
          code: string
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          open_to_external: boolean
          organization_id: string
          school_id: string
          status: string
          title: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          code: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          open_to_external?: boolean
          organization_id: string
          school_id: string
          status?: string
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          code?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          open_to_external?: boolean
          organization_id?: string
          school_id?: string
          status?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      academy_courses: {
        Row: {
          code: string
          created_at: string
          created_by: string | null
          description: string | null
          duration_hours: number | null
          id: string
          min_attendance_percent: number
          min_lesson_percent: number
          objectives: string | null
          open_to_external: boolean
          organization_id: string
          pass_mark: number | null
          school_id: string
          status: string
          title: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          code: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          duration_hours?: number | null
          id?: string
          min_attendance_percent?: number
          min_lesson_percent?: number
          objectives?: string | null
          open_to_external?: boolean
          organization_id: string
          pass_mark?: number | null
          school_id: string
          status?: string
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          code?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          duration_hours?: number | null
          id?: string
          min_attendance_percent?: number
          min_lesson_percent?: number
          objectives?: string | null
          open_to_external?: boolean
          organization_id?: string
          pass_mark?: number | null
          school_id?: string
          status?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      academy_programme_courses: {
        Row: {
          course_id: string
          created_at: string
          id: string
          organization_id: string
          programme_id: string
          required: boolean
          sort_order: number
        }
        Insert: {
          course_id: string
          created_at?: string
          id?: string
          organization_id: string
          programme_id: string
          required?: boolean
          sort_order?: number
        }
        Update: {
          course_id?: string
          created_at?: string
          id?: string
          organization_id?: string
          programme_id?: string
          required?: boolean
          sort_order?: number
        }
        Relationships: []
      }
      academy_prerequisites: {
        Row: {
          course_id: string
          created_at: string
          id: string
          organization_id: string
          required_course_id: string
        }
        Insert: {
          course_id: string
          created_at?: string
          id?: string
          organization_id: string
          required_course_id: string
        }
        Update: {
          course_id?: string
          created_at?: string
          id?: string
          organization_id?: string
          required_course_id?: string
        }
        Relationships: []
      }
      academy_modules: {
        Row: {
          course_id: string
          created_at: string
          created_by: string | null
          id: string
          organization_id: string
          sort_order: number
          title: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          course_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          organization_id: string
          sort_order?: number
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          course_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          organization_id?: string
          sort_order?: number
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      academy_lessons: {
        Row: {
          body: string | null
          course_id: string
          created_at: string
          created_by: string | null
          duration_minutes: number | null
          id: string
          kind: string
          module_id: string
          organization_id: string
          published: boolean
          sort_order: number
          title: string
          updated_at: string
          updated_by: string | null
          video_url: string | null
        }
        Insert: {
          body?: string | null
          course_id: string
          created_at?: string
          created_by?: string | null
          duration_minutes?: number | null
          id?: string
          kind: string
          module_id: string
          organization_id: string
          published?: boolean
          sort_order?: number
          title: string
          updated_at?: string
          updated_by?: string | null
          video_url?: string | null
        }
        Update: {
          body?: string | null
          course_id?: string
          created_at?: string
          created_by?: string | null
          duration_minutes?: number | null
          id?: string
          kind?: string
          module_id?: string
          organization_id?: string
          published?: boolean
          sort_order?: number
          title?: string
          updated_at?: string
          updated_by?: string | null
          video_url?: string | null
        }
        Relationships: []
      }
      academy_resources: {
        Row: {
          course_id: string
          created_at: string
          created_by: string | null
          id: string
          kind: string
          lesson_id: string | null
          mime_type: string
          organization_id: string
          size_bytes: number | null
          storage_path: string
          title: string
          updated_at: string
          updated_by: string | null
          uploaded_by_name: string | null
        }
        Insert: {
          course_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          kind: string
          lesson_id?: string | null
          mime_type: string
          organization_id: string
          size_bytes?: number | null
          storage_path: string
          title: string
          updated_at?: string
          updated_by?: string | null
          uploaded_by_name?: string | null
        }
        Update: {
          course_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          lesson_id?: string | null
          mime_type?: string
          organization_id?: string
          size_bytes?: number | null
          storage_path?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
          uploaded_by_name?: string | null
        }
        Relationships: []
      }
      academy_students: {
        Row: {
          branch_id: string
          city: string | null
          created_at: string
          created_by: string | null
          email: string | null
          external: boolean
          first_name: string
          id: string
          invite_email: string | null
          invite_expires_at: string | null
          invite_phone: string | null
          invite_token_hash: string | null
          last_name: string
          note: string | null
          organization_id: string
          person_id: string | null
          phone: string | null
          profile_id: string | null
          status: string
          student_number: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          branch_id: string
          city?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          external?: boolean
          first_name: string
          id?: string
          invite_email?: string | null
          invite_expires_at?: string | null
          invite_phone?: string | null
          invite_token_hash?: string | null
          last_name: string
          note?: string | null
          organization_id: string
          person_id?: string | null
          phone?: string | null
          profile_id?: string | null
          status?: string
          student_number?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          branch_id?: string
          city?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          external?: boolean
          first_name?: string
          id?: string
          invite_email?: string | null
          invite_expires_at?: string | null
          invite_phone?: string | null
          invite_token_hash?: string | null
          last_name?: string
          note?: string | null
          organization_id?: string
          person_id?: string | null
          phone?: string | null
          profile_id?: string | null
          status?: string
          student_number?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      academy_applications: {
        Row: {
          church_background: string | null
          city: string | null
          course_id: string | null
          created_at: string
          created_by: string | null
          decided_at: string | null
          decided_by_name: string | null
          decision_note: string | null
          email: string | null
          first_name: string
          id: string
          last_name: string
          motivation: string | null
          organization_id: string
          phone: string | null
          programme_id: string | null
          status: string
          student_id: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          church_background?: string | null
          city?: string | null
          course_id?: string | null
          created_at?: string
          created_by?: string | null
          decided_at?: string | null
          decided_by_name?: string | null
          decision_note?: string | null
          email: string | null
          first_name: string
          id?: string
          last_name: string
          motivation?: string | null
          organization_id: string
          phone?: string | null
          programme_id?: string | null
          status?: string
          student_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          church_background?: string | null
          city?: string | null
          course_id?: string | null
          created_at?: string
          created_by?: string | null
          decided_at?: string | null
          decided_by_name?: string | null
          decision_note?: string | null
          email?: string | null
          first_name?: string
          id?: string
          last_name?: string
          motivation?: string | null
          organization_id?: string
          phone?: string | null
          programme_id?: string | null
          status?: string
          student_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      academy_instructors: {
        Row: {
          approved_at: string | null
          approved_by_name: string | null
          bio: string | null
          branch_id: string | null
          created_at: string
          created_by: string | null
          email: string | null
          first_name: string
          id: string
          invite_email: string | null
          invite_expires_at: string | null
          invite_token_hash: string | null
          kind: string
          last_name: string
          organization_id: string
          person_id: string | null
          phone: string | null
          profile_id: string | null
          qualifications: string | null
          status: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          approved_at?: string | null
          approved_by_name?: string | null
          bio?: string | null
          branch_id?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          first_name: string
          id?: string
          invite_email?: string | null
          invite_expires_at?: string | null
          invite_token_hash?: string | null
          kind: string
          last_name: string
          organization_id: string
          person_id?: string | null
          phone?: string | null
          profile_id?: string | null
          qualifications?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          approved_at?: string | null
          approved_by_name?: string | null
          bio?: string | null
          branch_id?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          first_name?: string
          id?: string
          invite_email?: string | null
          invite_expires_at?: string | null
          invite_token_hash?: string | null
          kind?: string
          last_name?: string
          organization_id?: string
          person_id?: string | null
          phone?: string | null
          profile_id?: string | null
          qualifications?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      academy_classes: {
        Row: {
          branch_id: string
          capacity: number | null
          course_id: string
          created_at: string
          created_by: string | null
          delivery: string
          ends_on: string | null
          id: string
          meeting_url: string | null
          organization_id: string
          pace: string
          place: string | null
          self_enrol: boolean
          starts_on: string | null
          status: string
          title: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          branch_id: string
          capacity?: number | null
          course_id: string
          created_at?: string
          created_by?: string | null
          delivery: string
          ends_on?: string | null
          id?: string
          meeting_url?: string | null
          organization_id: string
          pace: string
          place?: string | null
          self_enrol?: boolean
          starts_on?: string | null
          status?: string
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          branch_id?: string
          capacity?: number | null
          course_id?: string
          created_at?: string
          created_by?: string | null
          delivery?: string
          ends_on?: string | null
          id?: string
          meeting_url?: string | null
          organization_id?: string
          pace?: string
          place?: string | null
          self_enrol?: boolean
          starts_on?: string | null
          status?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      academy_class_instructors: {
        Row: {
          can_grade: boolean
          class_id: string
          created_at: string
          created_by: string | null
          id: string
          instructor_id: string
          organization_id: string
          role: string
        }
        Insert: {
          can_grade?: boolean
          class_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          instructor_id: string
          organization_id: string
          role?: string
        }
        Update: {
          can_grade?: boolean
          class_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          instructor_id?: string
          organization_id?: string
          role?: string
        }
        Relationships: []
      }
      academy_programme_enrolments: {
        Row: {
          completed_on: string | null
          created_at: string
          created_by: string | null
          enrolled_on: string
          id: string
          organization_id: string
          programme_id: string
          status: string
          student_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          completed_on?: string | null
          created_at?: string
          created_by?: string | null
          enrolled_on?: string
          id?: string
          organization_id: string
          programme_id: string
          status?: string
          student_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          completed_on?: string | null
          created_at?: string
          created_by?: string | null
          enrolled_on?: string
          id?: string
          organization_id?: string
          programme_id?: string
          status?: string
          student_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      academy_enrolments: {
        Row: {
          attendance_percent: number | null
          class_id: string
          completed_on: string | null
          course_id: string
          created_at: string
          created_by: string | null
          decided_by_name: string | null
          enrolled_on: string | null
          final_grade: string | null
          final_score: number | null
          id: string
          lesson_percent: number | null
          organization_id: string
          override_note: string | null
          programme_enrolment_id: string | null
          status: string
          student_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          attendance_percent?: number | null
          class_id: string
          completed_on?: string | null
          course_id: string
          created_at?: string
          created_by?: string | null
          decided_by_name?: string | null
          enrolled_on?: string | null
          final_grade?: string | null
          final_score?: number | null
          id?: string
          lesson_percent?: number | null
          organization_id: string
          override_note?: string | null
          programme_enrolment_id?: string | null
          status?: string
          student_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          attendance_percent?: number | null
          class_id?: string
          completed_on?: string | null
          course_id?: string
          created_at?: string
          created_by?: string | null
          decided_by_name?: string | null
          enrolled_on?: string | null
          final_grade?: string | null
          final_score?: number | null
          id?: string
          lesson_percent?: number | null
          organization_id?: string
          override_note?: string | null
          programme_enrolment_id?: string | null
          status?: string
          student_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      academy_sessions: {
        Row: {
          class_id: string
          created_at: string
          created_by: string | null
          ends_at: string | null
          held_by: string | null
          id: string
          kind: string
          meeting_url: string | null
          organization_id: string
          place: string | null
          recording_url: string | null
          starts_at: string
          status: string
          topic: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          class_id: string
          created_at?: string
          created_by?: string | null
          ends_at?: string | null
          held_by?: string | null
          id?: string
          kind: string
          meeting_url?: string | null
          organization_id: string
          place?: string | null
          recording_url?: string | null
          starts_at: string
          status?: string
          topic: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          class_id?: string
          created_at?: string
          created_by?: string | null
          ends_at?: string | null
          held_by?: string | null
          id?: string
          kind?: string
          meeting_url?: string | null
          organization_id?: string
          place?: string | null
          recording_url?: string | null
          starts_at?: string
          status?: string
          topic?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      academy_attendance: {
        Row: {
          created_at: string
          created_by: string | null
          enrolment_id: string
          id: string
          organization_id: string
          recorded_by_name: string | null
          session_id: string
          status: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          enrolment_id: string
          id?: string
          organization_id: string
          recorded_by_name?: string | null
          session_id: string
          status: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          enrolment_id?: string
          id?: string
          organization_id?: string
          recorded_by_name?: string | null
          session_id?: string
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      academy_lesson_progress: {
        Row: {
          completed_at: string
          enrolment_id: string
          id: string
          lesson_id: string
          organization_id: string
        }
        Insert: {
          completed_at?: string
          enrolment_id: string
          id?: string
          lesson_id: string
          organization_id: string
        }
        Update: {
          completed_at?: string
          enrolment_id?: string
          id?: string
          lesson_id?: string
          organization_id?: string
        }
        Relationships: []
      }
      academy_assessments: {
        Row: {
          course_id: string
          created_at: string
          created_by: string | null
          file_allowed: boolean
          id: string
          instructions: string | null
          kind: string
          max_attempts: number
          max_score: number
          module_id: string | null
          organization_id: string
          published: boolean
          required: boolean
          retake_rule: string
          time_limit_minutes: number | null
          title: string
          updated_at: string
          updated_by: string | null
          weight: number
        }
        Insert: {
          course_id: string
          created_at?: string
          created_by?: string | null
          file_allowed?: boolean
          id?: string
          instructions?: string | null
          kind: string
          max_attempts?: number
          max_score?: number
          module_id?: string | null
          organization_id: string
          published?: boolean
          required?: boolean
          retake_rule?: string
          time_limit_minutes?: number | null
          title: string
          updated_at?: string
          updated_by?: string | null
          weight?: number
        }
        Update: {
          course_id?: string
          created_at?: string
          created_by?: string | null
          file_allowed?: boolean
          id?: string
          instructions?: string | null
          kind?: string
          max_attempts?: number
          max_score?: number
          module_id?: string | null
          organization_id?: string
          published?: boolean
          required?: boolean
          retake_rule?: string
          time_limit_minutes?: number | null
          title?: string
          updated_at?: string
          updated_by?: string | null
          weight?: number
        }
        Relationships: []
      }
      academy_questions: {
        Row: {
          answer_key: Json | null
          assessment_id: string
          created_at: string
          created_by: string | null
          id: string
          kind: string
          options: Json | null
          organization_id: string
          points: number
          prompt: string
          sort_order: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          answer_key?: Json | null
          assessment_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          kind: string
          options?: Json | null
          organization_id: string
          points?: number
          prompt: string
          sort_order?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          answer_key?: Json | null
          assessment_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          options?: Json | null
          organization_id?: string
          points?: number
          prompt?: string
          sort_order?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      academy_submissions: {
        Row: {
          answers: Json
          assessment_id: string
          attempt: number
          auto_score: number | null
          created_at: string
          created_by: string | null
          deadline_at: string | null
          enrolment_id: string
          feedback: string | null
          file_path: string | null
          graded_at: string | null
          graded_by_name: string | null
          id: string
          organization_id: string
          score: number | null
          started_at: string
          status: string
          submitted_at: string | null
          text_answer: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          answers?: Json
          assessment_id: string
          attempt: number
          auto_score?: number | null
          created_at?: string
          created_by?: string | null
          deadline_at?: string | null
          enrolment_id: string
          feedback?: string | null
          file_path?: string | null
          graded_at?: string | null
          graded_by_name?: string | null
          id?: string
          organization_id: string
          score?: number | null
          started_at?: string
          status?: string
          submitted_at?: string | null
          text_answer?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          answers?: Json
          assessment_id?: string
          attempt?: number
          auto_score?: number | null
          created_at?: string
          created_by?: string | null
          deadline_at?: string | null
          enrolment_id?: string
          feedback?: string | null
          file_path?: string | null
          graded_at?: string | null
          graded_by_name?: string | null
          id?: string
          organization_id?: string
          score?: number | null
          started_at?: string
          status?: string
          submitted_at?: string | null
          text_answer?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      academy_certificates: {
        Row: {
          created_at: string
          created_by: string | null
          enrolment_id: string | null
          final_grade: string | null
          id: string
          issued_by_name: string | null
          issued_on: string
          kind: string
          number: string
          organization_id: string
          programme_enrolment_id: string | null
          reissued_from: string | null
          signatories: Json
          status: string
          status_reason: string | null
          student_id: string
          student_name: string
          title: string
          updated_at: string
          updated_by: string | null
          verification_code: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          enrolment_id?: string | null
          final_grade?: string | null
          id?: string
          issued_by_name?: string | null
          issued_on: string
          kind: string
          number: string
          organization_id: string
          programme_enrolment_id?: string | null
          reissued_from?: string | null
          signatories?: Json
          status?: string
          status_reason?: string | null
          student_id: string
          student_name: string
          title: string
          updated_at?: string
          updated_by?: string | null
          verification_code: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          enrolment_id?: string | null
          final_grade?: string | null
          id?: string
          issued_by_name?: string | null
          issued_on?: string
          kind?: string
          number?: string
          organization_id?: string
          programme_enrolment_id?: string | null
          reissued_from?: string | null
          signatories?: Json
          status?: string
          status_reason?: string | null
          student_id?: string
          student_name?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
          verification_code?: string
        }
        Relationships: []
      }
      academy_certificate_events: {
        Row: {
          by_name: string | null
          certificate_id: string
          created_at: string
          event: string
          id: string
          organization_id: string
          reason: string | null
        }
        Insert: {
          by_name?: string | null
          certificate_id: string
          created_at?: string
          event: string
          id?: string
          organization_id: string
          reason?: string | null
        }
        Update: {
          by_name?: string | null
          certificate_id?: string
          created_at?: string
          event?: string
          id?: string
          organization_id?: string
          reason?: string | null
        }
        Relationships: []
      }
      academy_verifications: {
        Row: {
          certificate_id: string | null
          created_at: string
          found: boolean
          id: string
          organization_id: string
        }
        Insert: {
          certificate_id?: string | null
          created_at?: string
          found: boolean
          id?: string
          organization_id: string
        }
        Update: {
          certificate_id?: string | null
          created_at?: string
          found?: boolean
          id?: string
          organization_id?: string
        }
        Relationships: []
      }
      academy_fees: {
        Row: {
          active: boolean
          amount: number
          course_id: string | null
          created_at: string
          created_by: string | null
          currency: string
          external_only: boolean
          id: string
          kind: string
          label: string
          organization_id: string
          programme_id: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          active?: boolean
          amount: number
          course_id?: string | null
          created_at?: string
          created_by?: string | null
          currency: string
          external_only?: boolean
          id?: string
          kind: string
          label: string
          organization_id: string
          programme_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          active?: boolean
          amount?: number
          course_id?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          external_only?: boolean
          id?: string
          kind?: string
          label?: string
          organization_id?: string
          programme_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      academy_charges: {
        Row: {
          amount: number
          by_name: string | null
          created_at: string
          created_by: string | null
          currency: string
          enrolment_id: string | null
          fee_id: string | null
          id: string
          kind: string
          label: string
          organization_id: string
          programme_enrolment_id: string | null
          reason: string | null
          sponsor: string | null
          status: string
          student_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          amount: number
          by_name?: string | null
          created_at?: string
          created_by?: string | null
          currency: string
          enrolment_id?: string | null
          fee_id?: string | null
          id?: string
          kind: string
          label: string
          organization_id: string
          programme_enrolment_id?: string | null
          reason?: string | null
          sponsor?: string | null
          status?: string
          student_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          amount?: number
          by_name?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          enrolment_id?: string | null
          fee_id?: string | null
          id?: string
          kind?: string
          label?: string
          organization_id?: string
          programme_enrolment_id?: string | null
          reason?: string | null
          sponsor?: string | null
          status?: string
          student_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      academy_payments: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          currency: string
          fin_entry_id: string
          fin_status: string
          id: string
          method: string
          organization_id: string
          receipt_number: string
          received_by_name: string | null
          received_on: string
          reference: string | null
          student_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          currency: string
          fin_entry_id: string
          fin_status?: string
          id?: string
          method: string
          organization_id: string
          receipt_number: string
          received_by_name?: string | null
          received_on: string
          reference?: string | null
          student_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          currency?: string
          fin_entry_id?: string
          fin_status?: string
          id?: string
          method?: string
          organization_id?: string
          receipt_number?: string
          received_by_name?: string | null
          received_on?: string
          reference?: string | null
          student_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      academy_announcements: {
        Row: {
          body: string
          by_name: string | null
          class_id: string | null
          created_at: string
          created_by: string | null
          id: string
          organization_id: string
          title: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          body: string
          by_name?: string | null
          class_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          organization_id: string
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          body?: string
          by_name?: string | null
          class_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          organization_id?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }

      hr_attendance: {
        Row: {
          check_in: string | null
          check_out: string | null
          created_at: string
          created_by: string | null
          employee_id: string
          id: string
          note: string | null
          organization_id: string
          recorded_by_name: string | null
          status: string
          updated_at: string
          updated_by: string | null
          work_date: string
        }
        Insert: {
          check_in?: string | null
          check_out?: string | null
          created_at?: string
          created_by?: string | null
          employee_id: string
          id?: string
          note?: string | null
          organization_id: string
          recorded_by_name?: string | null
          status: string
          updated_at?: string
          updated_by?: string | null
          work_date: string
        }
        Update: {
          check_in?: string | null
          check_out?: string | null
          created_at?: string
          created_by?: string | null
          employee_id?: string
          id?: string
          note?: string | null
          organization_id?: string
          recorded_by_name?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
          work_date?: string
        }
        Relationships: []
      }
      hr_review_cycles: {
        Row: {
          created_at: string
          created_by: string | null
          ends_on: string
          id: string
          name: string
          organization_id: string
          starts_on: string
          status: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          ends_on: string
          id?: string
          name: string
          organization_id: string
          starts_on: string
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          ends_on?: string
          id?: string
          name?: string
          organization_id?: string
          starts_on?: string
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      hr_objectives: {
        Row: {
          created_at: string
          created_by: string | null
          cycle_id: string | null
          due_on: string | null
          employee_id: string
          id: string
          measure: string | null
          organization_id: string
          set_by_name: string | null
          status: string
          title: string
          updated_at: string
          updated_by: string | null
          weight: number | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          cycle_id?: string | null
          due_on?: string | null
          employee_id: string
          id?: string
          measure?: string | null
          organization_id: string
          set_by_name?: string | null
          status?: string
          title: string
          updated_at?: string
          updated_by?: string | null
          weight?: number | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          cycle_id?: string | null
          due_on?: string | null
          employee_id?: string
          id?: string
          measure?: string | null
          organization_id?: string
          set_by_name?: string | null
          status?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
          weight?: number | null
        }
        Relationships: []
      }
      hr_reviews: {
        Row: {
          acknowledged_at: string | null
          created_at: string
          created_by: string | null
          cycle_id: string
          development_plan: string | null
          employee_comment: string | null
          employee_id: string
          id: string
          improvements: string | null
          manager_assessment: string | null
          organization_id: string
          promotion_recommended: boolean
          rating: number | null
          reviewed_at: string | null
          reviewed_by_name: string | null
          reviewer_employee_id: string | null
          self_assessment: string | null
          status: string
          strengths: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          acknowledged_at?: string | null
          created_at?: string
          created_by?: string | null
          cycle_id: string
          development_plan?: string | null
          employee_comment?: string | null
          employee_id: string
          id?: string
          improvements?: string | null
          manager_assessment?: string | null
          organization_id: string
          promotion_recommended?: boolean
          rating?: number | null
          reviewed_at?: string | null
          reviewed_by_name?: string | null
          reviewer_employee_id?: string | null
          self_assessment?: string | null
          status?: string
          strengths?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          acknowledged_at?: string | null
          created_at?: string
          created_by?: string | null
          cycle_id?: string
          development_plan?: string | null
          employee_comment?: string | null
          employee_id?: string
          id?: string
          improvements?: string | null
          manager_assessment?: string | null
          organization_id?: string
          promotion_recommended?: boolean
          rating?: number | null
          reviewed_at?: string | null
          reviewed_by_name?: string | null
          reviewer_employee_id?: string | null
          self_assessment?: string | null
          status?: string
          strengths?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      hr_training_requirements: {
        Row: {
          course_id: string | null
          active: boolean
          applies_to: string
          category: string | null
          created_at: string
          created_by: string | null
          id: string
          kind: string
          organization_id: string
          position_id: string | null
          programme_id: string | null
          renew_months: number | null
          title: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          course_id?: string | null
          active?: boolean
          applies_to?: string
          category?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          organization_id: string
          position_id?: string | null
          programme_id?: string | null
          renew_months?: number | null
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          course_id?: string | null
          active?: boolean
          applies_to?: string
          category?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          organization_id?: string
          position_id?: string | null
          programme_id?: string | null
          renew_months?: number | null
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      hr_training: {
        Row: {
          course_id: string | null
          certificate_document_id: string | null
          completed_on: string | null
          created_at: string
          created_by: string | null
          employee_id: string
          expires_on: string | null
          id: string
          kind: string
          note: string | null
          organization_id: string
          programme_id: string | null
          provider: string | null
          requirement_id: string | null
          starts_on: string | null
          status: string
          title: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          course_id?: string | null
          certificate_document_id?: string | null
          completed_on?: string | null
          created_at?: string
          created_by?: string | null
          employee_id: string
          expires_on?: string | null
          id?: string
          kind: string
          note?: string | null
          organization_id: string
          programme_id?: string | null
          provider?: string | null
          requirement_id?: string | null
          starts_on?: string | null
          status?: string
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          course_id?: string | null
          certificate_document_id?: string | null
          completed_on?: string | null
          created_at?: string
          created_by?: string | null
          employee_id?: string
          expires_on?: string | null
          id?: string
          kind?: string
          note?: string | null
          organization_id?: string
          programme_id?: string | null
          provider?: string | null
          requirement_id?: string | null
          starts_on?: string | null
          status?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      hr_pay_components: {
        Row: {
          active: boolean
          applies_to_all: boolean
          calculation: string
          code: string
          created_at: string
          created_by: string | null
          default_value: number
          id: string
          kind: string
          name: string
          note: string | null
          organization_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          active?: boolean
          applies_to_all?: boolean
          calculation: string
          code: string
          created_at?: string
          created_by?: string | null
          default_value?: number
          id?: string
          kind: string
          name: string
          note?: string | null
          organization_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          active?: boolean
          applies_to_all?: boolean
          calculation?: string
          code?: string
          created_at?: string
          created_by?: string | null
          default_value?: number
          id?: string
          kind?: string
          name?: string
          note?: string | null
          organization_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      hr_salaries: {
        Row: {
          base_amount: number
          created_at: string
          created_by: string | null
          currency: string
          effective_from: string
          employee_id: string
          grade: string | null
          id: string
          organization_id: string
          reason: string | null
          set_by_name: string | null
        }
        Insert: {
          base_amount: number
          created_at?: string
          created_by?: string | null
          currency: string
          effective_from: string
          employee_id: string
          grade?: string | null
          id?: string
          organization_id: string
          reason?: string | null
          set_by_name?: string | null
        }
        Update: {
          base_amount?: number
          created_at?: string
          created_by?: string | null
          currency?: string
          effective_from?: string
          employee_id?: string
          grade?: string | null
          id?: string
          organization_id?: string
          reason?: string | null
          set_by_name?: string | null
        }
        Relationships: []
      }
      hr_employee_components: {
        Row: {
          component_id: string
          created_at: string
          created_by: string | null
          employee_id: string
          from_date: string
          id: string
          organization_id: string
          to_date: string | null
          updated_at: string
          updated_by: string | null
          value: number
        }
        Insert: {
          component_id: string
          created_at?: string
          created_by?: string | null
          employee_id: string
          from_date: string
          id?: string
          organization_id: string
          to_date?: string | null
          updated_at?: string
          updated_by?: string | null
          value: number
        }
        Update: {
          component_id?: string
          created_at?: string
          created_by?: string | null
          employee_id?: string
          from_date?: string
          id?: string
          organization_id?: string
          to_date?: string | null
          updated_at?: string
          updated_by?: string | null
          value?: number
        }
        Relationships: []
      }
      hr_payroll_runs: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          approved_by_name: string | null
          created_at: string
          created_by: string | null
          id: string
          note: string | null
          organization_id: string
          period: string
          prepared_by: string | null
          prepared_by_name: string | null
          status: string
          totals: Json
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          approved_by_name?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          organization_id: string
          period: string
          prepared_by?: string | null
          prepared_by_name?: string | null
          status?: string
          totals?: Json
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          approved_by_name?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          organization_id?: string
          period?: string
          prepared_by?: string | null
          prepared_by_name?: string | null
          status?: string
          totals?: Json
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      hr_payslips: {
        Row: {
          period: string
          allowances: number
          base_amount: number
          created_at: string
          currency: string
          deductions: number
          employee_id: string
          employer_cost: number
          gross: number
          id: string
          lines: Json
          net: number
          organization_id: string
          run_id: string
        }
        Insert: {
          period: string
          allowances: number
          base_amount: number
          created_at?: string
          currency: string
          deductions: number
          employee_id: string
          employer_cost: number
          gross: number
          id?: string
          lines?: Json
          net: number
          organization_id: string
          run_id: string
        }
        Update: {
          period?: string
          allowances?: number
          base_amount?: number
          created_at?: string
          currency?: string
          deductions?: number
          employee_id?: string
          employer_cost?: number
          gross?: number
          id?: string
          lines?: Json
          net?: number
          organization_id?: string
          run_id?: string
        }
        Relationships: []
      }

      campaign_reports: {
        Row: {
          by_name: string | null
          campaign_id: string
          challenges: string | null
          created_at: string
          created_by: string | null
          expenditure_usd: number | null
          id: string
          kind: string
          organization_id: string
          report_on: string
          summary: string
        }
        Insert: {
          by_name?: string | null
          campaign_id: string
          challenges?: string | null
          created_at?: string
          created_by?: string | null
          expenditure_usd?: number | null
          id?: string
          kind: string
          organization_id: string
          report_on: string
          summary: string
        }
        Update: {
          by_name?: string | null
          campaign_id?: string
          challenges?: string | null
          created_at?: string
          created_by?: string | null
          expenditure_usd?: number | null
          id?: string
          kind?: string
          organization_id?: string
          report_on?: string
          summary?: string
        }
        Relationships: []
      }
      evangelism_approvals: {
        Row: {
          actor: string | null
          actor_name: string | null
          created_at: string
          decision: string
          id: string
          note: string | null
          object_id: string
          object_type: string
          organization_id: string
        }
        Insert: {
          actor?: string | null
          actor_name?: string | null
          created_at?: string
          decision: string
          id?: string
          note?: string | null
          object_id: string
          object_type: string
          organization_id: string
        }
        Update: {
          actor?: string | null
          actor_name?: string | null
          created_at?: string
          decision?: string
          id?: string
          note?: string | null
          object_id?: string
          object_type?: string
          organization_id?: string
        }
        Relationships: []
      }
      members: {
        Row: {
          card_valid_until: string | null
          archived_at: string | null
          archived_by: string | null
          assigned_pastor_profile_id: string | null
          branch_id: string
          created_at: string
          created_by: string | null
          first_visit_on: string | null
          id: string
          joined_on: string | null
          member_number: string
          organization_id: string
          person_id: string
          status: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          card_valid_until?: string | null
          archived_at?: string | null
          archived_by?: string | null
          assigned_pastor_profile_id?: string | null
          branch_id: string
          created_at?: string
          created_by?: string | null
          first_visit_on?: string | null
          id?: string
          joined_on?: string | null
          member_number?: string
          organization_id: string
          person_id: string
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          card_valid_until?: string | null
          archived_at?: string | null
          archived_by?: string | null
          assigned_pastor_profile_id?: string | null
          branch_id?: string
          created_at?: string
          created_by?: string | null
          first_visit_on?: string | null
          id?: string
          joined_on?: string | null
          member_number?: string
          organization_id?: string
          person_id?: string
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      modules: {
        Row: {
          code: string
          created_at: string
          is_core: boolean
          name: Json
        }
        Insert: {
          code: string
          created_at?: string
          is_core?: boolean
          name: Json
        }
        Update: {
          code?: string
          created_at?: string
          is_core?: boolean
          name?: Json
        }
        Relationships: []
      }
      organization_public_profiles: {
        Row: {
          address: string | null
          address_i18n: Json | null
          brand_accent: string | null
          brand_primary: string | null
          created_at: string
          created_by: string | null
          email: string | null
          hero_media_id: string | null
          landmark: Json | null
          logo_media_id: string | null
          organization_id: string
          pastor_message: Json | null
          pastor_name: string | null
          pastor_name_i18n: Json | null
          pastor_title: Json | null
          phone: string | null
          social: Json | null
          updated_at: string
          updated_by: string | null
          welcome_headline: Json | null
          welcome_message: Json | null
          whatsapp: string | null
        }
        Insert: {
          address?: string | null
          address_i18n?: Json | null
          brand_accent?: string | null
          brand_primary?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          hero_media_id?: string | null
          landmark?: Json | null
          logo_media_id?: string | null
          organization_id: string
          pastor_message?: Json | null
          pastor_name?: string | null
          pastor_name_i18n?: Json | null
          pastor_title?: Json | null
          phone?: string | null
          social?: Json | null
          updated_at?: string
          updated_by?: string | null
          welcome_headline?: Json | null
          welcome_message?: Json | null
          whatsapp?: string | null
        }
        Update: {
          address?: string | null
          address_i18n?: Json | null
          brand_accent?: string | null
          brand_primary?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          hero_media_id?: string | null
          landmark?: Json | null
          logo_media_id?: string | null
          organization_id?: string
          pastor_message?: Json | null
          pastor_name?: string | null
          pastor_name_i18n?: Json | null
          pastor_title?: Json | null
          phone?: string | null
          social?: Json | null
          updated_at?: string
          updated_by?: string | null
          welcome_headline?: Json | null
          welcome_message?: Json | null
          whatsapp?: string | null
        }
        Relationships: []
      }
      organization_subscriptions: {
        Row: {
          created_at: string
          created_by: string | null
          current_period_end: string | null
          current_period_start: string
          id: string
          organization_id: string
          plan_id: string
          status: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          current_period_end?: string | null
          current_period_start?: string
          id?: string
          organization_id: string
          plan_id: string
          status: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          current_period_end?: string | null
          current_period_start?: string
          id?: string
          organization_id?: string
          plan_id?: string
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      organizations: {
        Row: {
          base_currency: string
          created_at: string
          created_by: string | null
          default_locale: string
          id: string
          name: string
          slug: string
          status: string
          timezone: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          base_currency: string
          created_at?: string
          created_by?: string | null
          default_locale: string
          id?: string
          name: string
          slug: string
          status?: string
          timezone: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          base_currency?: string
          created_at?: string
          created_by?: string | null
          default_locale?: string
          id?: string
          name?: string
          slug?: string
          status?: string
          timezone?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      permissions: {
        Row: {
          code: string
          created_at: string
          description: Json | null
          module_code: string
          scope_kind: string
        }
        Insert: {
          code: string
          created_at?: string
          description?: Json | null
          module_code: string
          scope_kind: string
        }
        Update: {
          code?: string
          created_at?: string
          description?: Json | null
          module_code?: string
          scope_kind?: string
        }
        Relationships: []
      }
      attendance_sessions: {
        Row: {
          branch_id: string
          checkin_code: string
          closed_at: string | null
          closed_by: string | null
          count_children: number | null
          count_first_time: number | null
          count_men: number | null
          count_women: number | null
          ends_at: string | null
          expected_attendance: number | null
          leader_person_id: string | null
          service_type: string | null
          venue: string | null
          created_at: string
          created_by: string | null
          held_on: string
          id: string
          kind: string
          note: string | null
          organization_id: string
          starts_at: string | null
          status: string
          title: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          branch_id: string
          checkin_code?: string
          closed_at?: string | null
          closed_by?: string | null
          count_children?: number | null
          count_first_time?: number | null
          count_men?: number | null
          count_women?: number | null
          ends_at?: string | null
          expected_attendance?: number | null
          leader_person_id?: string | null
          service_type?: string | null
          venue?: string | null
          created_at?: string
          created_by?: string | null
          held_on?: string
          id?: string
          kind?: string
          note?: string | null
          organization_id: string
          starts_at?: string | null
          status?: string
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          branch_id?: string
          checkin_code?: string
          closed_at?: string | null
          closed_by?: string | null
          count_children?: number | null
          count_first_time?: number | null
          count_men?: number | null
          count_women?: number | null
          ends_at?: string | null
          expected_attendance?: number | null
          leader_person_id?: string | null
          service_type?: string | null
          venue?: string | null
          created_at?: string
          created_by?: string | null
          held_on?: string
          id?: string
          kind?: string
          note?: string | null
          organization_id?: string
          starts_at?: string | null
          status?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      attendance_records: {
        Row: {
          branch_id: string
          created_at: string
          created_by: string | null
          id: string
          method: string
          organization_id: string
          person_id: string
          recorded_at: string
          recorded_by: string | null
          session_id: string
        }
        Insert: {
          branch_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          method?: string
          organization_id: string
          person_id: string
          recorded_at?: string
          recorded_by?: string | null
          session_id: string
        }
        Update: {
          branch_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          method?: string
          organization_id?: string
          person_id?: string
          recorded_at?: string
          recorded_by?: string | null
          session_id?: string
        }
        Relationships: []
      }
      attendance_corrections: {
        Row: {
          action: string
          actor_profile_id: string | null
          branch_id: string
          created_at: string
          id: string
          organization_id: string
          person_id: string
          reason: string
          session_id: string
        }
        Insert: {
          action: string
          actor_profile_id?: string | null
          branch_id: string
          created_at?: string
          id?: string
          organization_id: string
          person_id: string
          reason: string
          session_id: string
        }
        Update: {
          action?: string
          actor_profile_id?: string | null
          branch_id?: string
          created_at?: string
          id?: string
          organization_id?: string
          person_id?: string
          reason?: string
          session_id?: string
        }
        Relationships: []
      }
      reading_triggers: {
        Row: {
          code: string
          created_at: string
          created_by: string | null
          enabled: boolean
          id: string
          message_en: string
          message_fr: string
          organization_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          code: string
          created_at?: string
          created_by?: string | null
          enabled?: boolean
          id?: string
          message_en: string
          message_fr: string
          organization_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          code?: string
          created_at?: string
          created_by?: string | null
          enabled?: boolean
          id?: string
          message_en?: string
          message_fr?: string
          organization_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      reading_preferences: {
        Row: {
          auto_messages: boolean
          channel_email: boolean
          channel_push: boolean
          channel_whatsapp: boolean
          created_at: string
          created_by: string | null
          id: string
          organization_id: string
          person_id: string
          reminder_time: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          auto_messages?: boolean
          channel_email?: boolean
          channel_push?: boolean
          channel_whatsapp?: boolean
          created_at?: string
          created_by?: string | null
          id?: string
          organization_id: string
          person_id: string
          reminder_time?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          auto_messages?: boolean
          channel_email?: boolean
          channel_push?: boolean
          channel_whatsapp?: boolean
          created_at?: string
          created_by?: string | null
          id?: string
          organization_id?: string
          person_id?: string
          reminder_time?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      reading_followups: {
        Row: {
          branch_id: string
          created_at: string
          created_by: string | null
          done_at: string | null
          due_on: string
          id: string
          note: string | null
          organization_id: string
          person_id: string
          plan_id: string
          status: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          branch_id?: string
          created_at?: string
          created_by?: string | null
          done_at?: string | null
          due_on: string
          id?: string
          note?: string | null
          organization_id: string
          person_id: string
          plan_id: string
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          branch_id?: string
          created_at?: string
          created_by?: string | null
          done_at?: string | null
          due_on?: string
          id?: string
          note?: string | null
          organization_id?: string
          person_id?: string
          plan_id?: string
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      devotionals: {
        Row: {
          audio_url: string | null
          body: string
          created_at: string
          created_by: string | null
          id: string
          kind: string
          language: string
          organization_id: string
          publish_on: string
          reflection_questions: string | null
          scripture_ref: string | null
          status: string
          title: string
          updated_at: string
          updated_by: string | null
          video_url: string | null
        }
        Insert: {
          audio_url?: string | null
          body?: string
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          language?: string
          organization_id: string
          publish_on?: string
          reflection_questions?: string | null
          scripture_ref?: string | null
          status?: string
          title: string
          updated_at?: string
          updated_by?: string | null
          video_url?: string | null
        }
        Update: {
          audio_url?: string | null
          body?: string
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          language?: string
          organization_id?: string
          publish_on?: string
          reflection_questions?: string | null
          scripture_ref?: string | null
          status?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
          video_url?: string | null
        }
        Relationships: []
      }
      formation_programmes: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          ends_on: string | null
          id: string
          kind: string
          organization_id: string
          starts_on: string | null
          status: string
          title: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          ends_on?: string | null
          id?: string
          kind?: string
          organization_id: string
          starts_on?: string | null
          status?: string
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          ends_on?: string | null
          id?: string
          kind?: string
          organization_id?: string
          starts_on?: string | null
          status?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      formation_steps: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          instructions: string | null
          organization_id: string
          programme_id: string
          sort_order: number
          title: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          instructions?: string | null
          organization_id: string
          programme_id: string
          sort_order?: number
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          instructions?: string | null
          organization_id?: string
          programme_id?: string
          sort_order?: number
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      formation_participants: {
        Row: {
          branch_id: string
          created_at: string
          created_by: string | null
          id: string
          joined_on: string
          left_at: string | null
          organization_id: string
          person_id: string
          programme_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          branch_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          joined_on?: string
          left_at?: string | null
          organization_id: string
          person_id: string
          programme_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          branch_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          joined_on?: string
          left_at?: string | null
          organization_id?: string
          person_id?: string
          programme_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      fin_accounts: {
        Row: {
          archived_at: string | null
          branch_id: string
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          kind: string
          legacy_id: string | null
          name: string
          organization_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          archived_at?: string | null
          branch_id: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          kind?: string
          legacy_id?: string | null
          name: string
          organization_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          archived_at?: string | null
          branch_id?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          kind?: string
          legacy_id?: string | null
          name?: string
          organization_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      fin_exchange_rates: {
        Row: {
          cdf_per_usd: number
          created_at: string
          created_by: string | null
          effective_on: string
          id: string
          organization_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          cdf_per_usd: number
          created_at?: string
          created_by?: string | null
          effective_on: string
          id?: string
          organization_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          cdf_per_usd?: number
          created_at?: string
          created_by?: string | null
          effective_on?: string
          id?: string
          organization_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      fin_projects: {
        Row: {
          steps: Json
          closed_on: string | null
          closed_by_name: string | null
          closing_note: string | null
          account_id: string | null
          branch_id: string
          category: string | null
          created_at: string
          created_by: string | null
          currency: string
          description: string | null
          ends_on: string | null
          id: string
          lead_name: string | null
          legacy_id: string | null
          name: string
          organization_id: string
          progress: number
          starts_on: string | null
          status: string
          target_amount: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          steps?: Json
          closed_on?: string | null
          closed_by_name?: string | null
          closing_note?: string | null
          account_id?: string | null
          branch_id: string
          category?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          description?: string | null
          ends_on?: string | null
          id?: string
          lead_name?: string | null
          legacy_id?: string | null
          name: string
          organization_id: string
          progress?: number
          starts_on?: string | null
          status?: string
          target_amount?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          steps?: Json
          closed_on?: string | null
          closed_by_name?: string | null
          closing_note?: string | null
          account_id?: string | null
          branch_id?: string
          category?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          description?: string | null
          ends_on?: string | null
          id?: string
          lead_name?: string | null
          legacy_id?: string | null
          name?: string
          organization_id?: string
          progress?: number
          starts_on?: string | null
          status?: string
          target_amount?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      fin_pledges: {
        Row: {
          anonymous: boolean
          history: Json
          amount: number
          created_at: string
          created_by: string | null
          id: string
          legacy_id: string | null
          organization_id: string
          person_id: string | null
          phone: string | null
          pledged_on: string | null
          pledger_name: string
          project_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          anonymous?: boolean
          history?: Json
          amount?: number
          created_at?: string
          created_by?: string | null
          id?: string
          legacy_id?: string | null
          organization_id: string
          person_id?: string | null
          phone?: string | null
          pledged_on?: string | null
          pledger_name: string
          project_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          anonymous?: boolean
          history?: Json
          amount?: number
          created_at?: string
          created_by?: string | null
          id?: string
          legacy_id?: string | null
          organization_id?: string
          person_id?: string | null
          phone?: string | null
          pledged_on?: string | null
          pledger_name?: string
          project_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      fin_settings: {
        Row: {
          cdf_high: number
          cdf_low: number
          created_at: string
          created_by: string | null
          id: string
          organization_id: string
          updated_at: string
          updated_by: string | null
          usd_high: number
          usd_low: number
        }
        Insert: {
          cdf_high?: number
          cdf_low?: number
          created_at?: string
          created_by?: string | null
          id?: string
          organization_id: string
          updated_at?: string
          updated_by?: string | null
          usd_high?: number
          usd_low?: number
        }
        Update: {
          cdf_high?: number
          cdf_low?: number
          created_at?: string
          created_by?: string | null
          id?: string
          organization_id?: string
          updated_at?: string
          updated_by?: string | null
          usd_high?: number
          usd_low?: number
        }
        Relationships: []
      }
      fin_collections: {
        Row: {
          attendance: number | null
          remark: string | null
          cancelled_on: string | null
          cancelled_by_name: string | null
          cancelled_detail: string | null
          account_id: string
          branch_id: string
          created_at: string
          created_by: string | null
          handed_by: string | null
          id: string
          occasion: string
          organization_id: string
          received_on: string
          recorded_by: string | null
          recorded_by_name: string | null
          updated_at: string
          updated_by: string | null
          witness: string | null
        }
        Insert: {
          attendance?: number | null
          remark?: string | null
          cancelled_on?: string | null
          cancelled_by_name?: string | null
          cancelled_detail?: string | null
          account_id: string
          branch_id: string
          created_at?: string
          created_by?: string | null
          handed_by?: string | null
          id?: string
          occasion: string
          organization_id: string
          received_on: string
          recorded_by?: string | null
          recorded_by_name?: string | null
          updated_at?: string
          updated_by?: string | null
          witness?: string | null
        }
        Update: {
          attendance?: number | null
          remark?: string | null
          cancelled_on?: string | null
          cancelled_by_name?: string | null
          cancelled_detail?: string | null
          account_id?: string
          branch_id?: string
          created_at?: string
          created_by?: string | null
          handed_by?: string | null
          id?: string
          occasion?: string
          organization_id?: string
          received_on?: string
          recorded_by?: string | null
          recorded_by_name?: string | null
          updated_at?: string
          updated_by?: string | null
          witness?: string | null
        }
        Relationships: []
      }
      fin_requests: {
        Row: {
          evangelism_line: string | null
          grid_on: string | null
          activity_id: string | null
          round: number
          payroll_run_id: string | null
          mission_id: string | null
          account_id: string
          amount: number
          auto: boolean
          beneficiary: string | null
          branch_id: string
          circuit: number[]
          created_at: string
          created_by: string | null
          currency: string
          due_on: string | null
          campaign_id: string | null
          ministry_id: string | null
          entry_id: string | null
          id: string
          justification: string
          kind: string
          organization_id: string
          paid_by: string | null
          paid_on: string | null
          recurring_item_id: string | null
          reference: string
          reject_reason: string | null
          requested_by: string | null
          requested_by_name: string | null
          rubric: string
          status: string
          step: number
          subject: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          evangelism_line?: string | null
          grid_on?: string | null
          activity_id?: string | null
          round?: number
          payroll_run_id?: string | null
          mission_id?: string | null
          account_id: string
          amount: number
          auto?: boolean
          beneficiary?: string | null
          branch_id: string
          circuit: number[]
          created_at?: string
          created_by?: string | null
          currency: string
          due_on?: string | null
          campaign_id?: string | null
          ministry_id?: string | null
          entry_id?: string | null
          id?: string
          justification: string
          kind?: string
          organization_id: string
          paid_by?: string | null
          paid_on?: string | null
          recurring_item_id?: string | null
          reference: string
          reject_reason?: string | null
          requested_by?: string | null
          requested_by_name?: string | null
          rubric: string
          status?: string
          step?: number
          subject: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          evangelism_line?: string | null
          grid_on?: string | null
          activity_id?: string | null
          round?: number
          payroll_run_id?: string | null
          mission_id?: string | null
          account_id?: string
          amount?: number
          auto?: boolean
          beneficiary?: string | null
          branch_id?: string
          circuit?: number[]
          created_at?: string
          created_by?: string | null
          currency?: string
          due_on?: string | null
          campaign_id?: string | null
          ministry_id?: string | null
          entry_id?: string | null
          id?: string
          justification?: string
          kind?: string
          organization_id?: string
          paid_by?: string | null
          paid_on?: string | null
          recurring_item_id?: string | null
          reference?: string
          reject_reason?: string | null
          requested_by?: string | null
          requested_by_name?: string | null
          rubric?: string
          status?: string
          step?: number
          subject?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      fin_request_events: {
        Row: {
          round: number
          action: string
          actor: string | null
          actor_name: string | null
          created_at: string
          id: string
          note: string | null
          organization_id: string
          request_id: string
          step_code: number | null
        }
        Insert: {
          round?: number
          action: string
          actor?: string | null
          actor_name?: string | null
          created_at?: string
          id?: string
          note?: string | null
          organization_id: string
          request_id: string
          step_code?: number | null
        }
        Update: {
          round?: number
          action?: string
          actor?: string | null
          actor_name?: string | null
          created_at?: string
          id?: string
          note?: string | null
          organization_id?: string
          request_id?: string
          step_code?: number | null
        }
        Relationships: []
      }
      fin_closings: {
        Row: {
          income_usd: number | null
          expense_usd: number | null
          closed_at: string
          closed_by: string | null
          closed_by_name: string | null
          created_at: string
          created_by: string | null
          id: string
          month: string
          organization_id: string
          reopen_reason: string | null
          reopened_at: string | null
          reopened_by: string | null
          reopened_by_name: string | null
          status: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          income_usd?: number | null
          expense_usd?: number | null
          closed_at?: string
          closed_by?: string | null
          closed_by_name?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          month: string
          organization_id: string
          reopen_reason?: string | null
          reopened_at?: string | null
          reopened_by?: string | null
          reopened_by_name?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          income_usd?: number | null
          expense_usd?: number | null
          closed_at?: string
          closed_by?: string | null
          closed_by_name?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          month?: string
          organization_id?: string
          reopen_reason?: string | null
          reopened_at?: string | null
          reopened_by?: string | null
          reopened_by_name?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      fin_counts: {
        Row: {
          bills: Json | null
          regularised_on: string | null
          regularised_by: string | null
          account_id: string
          branch_id: string
          counted: number
          counted_by: string | null
          counted_by_name: string | null
          counted_on: string
          created_at: string
          created_by: string | null
          currency: string
          expected: number
          id: string
          note: string | null
          organization_id: string
          status: string
          updated_at: string
          updated_by: string | null
          validated_at: string | null
          validated_by: string | null
          validated_by_name: string | null
          witness: string | null
        }
        Insert: {
          bills?: Json | null
          regularised_on?: string | null
          regularised_by?: string | null
          account_id: string
          branch_id: string
          counted: number
          counted_by?: string | null
          counted_by_name?: string | null
          counted_on: string
          created_at?: string
          created_by?: string | null
          currency: string
          expected: number
          id?: string
          note?: string | null
          organization_id: string
          status?: string
          updated_at?: string
          updated_by?: string | null
          validated_at?: string | null
          validated_by?: string | null
          validated_by_name?: string | null
          witness?: string | null
        }
        Update: {
          bills?: Json | null
          regularised_on?: string | null
          regularised_by?: string | null
          account_id?: string
          branch_id?: string
          counted?: number
          counted_by?: string | null
          counted_by_name?: string | null
          counted_on?: string
          created_at?: string
          created_by?: string | null
          currency?: string
          expected?: number
          id?: string
          note?: string | null
          organization_id?: string
          status?: string
          updated_at?: string
          updated_by?: string | null
          validated_at?: string | null
          validated_by?: string | null
          validated_by_name?: string | null
          witness?: string | null
        }
        Relationships: []
      }
      fin_reconciliations: {
        Row: {
          account_id: string
          book_balance: number
          branch_id: string
          cleared_balance: number
          created_at: string
          created_by: string | null
          currency: string
          difference: number
          id: string
          note: string | null
          organization_id: string
          prepared_by: string | null
          prepared_by_name: string | null
          statement_balance: number
          statement_date: string
          status: string
          updated_at: string
          updated_by: string | null
          validated_at: string | null
          validated_by: string | null
          validated_by_name: string | null
        }
        Insert: {
          account_id: string
          book_balance: number
          branch_id: string
          cleared_balance: number
          created_at?: string
          created_by?: string | null
          currency: string
          difference: number
          id?: string
          note?: string | null
          organization_id: string
          prepared_by?: string | null
          prepared_by_name?: string | null
          statement_balance: number
          statement_date: string
          status?: string
          updated_at?: string
          updated_by?: string | null
          validated_at?: string | null
          validated_by?: string | null
          validated_by_name?: string | null
        }
        Update: {
          account_id?: string
          book_balance?: number
          branch_id?: string
          cleared_balance?: number
          created_at?: string
          created_by?: string | null
          currency?: string
          difference?: number
          id?: string
          note?: string | null
          organization_id?: string
          prepared_by?: string | null
          prepared_by_name?: string | null
          statement_balance?: number
          statement_date?: string
          status?: string
          updated_at?: string
          updated_by?: string | null
          validated_at?: string | null
          validated_by?: string | null
          validated_by_name?: string | null
        }
        Relationships: []
      }
      fin_reconciliation_lines: {
        Row: {
          created_at: string
          entry_id: string
          id: string
          organization_id: string
          reconciliation_id: string
        }
        Insert: {
          created_at?: string
          entry_id: string
          id?: string
          organization_id: string
          reconciliation_id: string
        }
        Update: {
          created_at?: string
          entry_id?: string
          id?: string
          organization_id?: string
          reconciliation_id?: string
        }
        Relationships: []
      }
      fin_recurring_items: {
        Row: {
          yearly_change: Json
          account_id: string
          active: boolean
          amount: number
          created_at: string
          created_by: string | null
          currency: string
          expense_kind: string
          frequency: string
          id: string
          label: string
          last_generated_on: string | null
          legacy_id: string | null
          organization_id: string
          rubric: string
          starts_on: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          yearly_change?: Json
          account_id: string
          active?: boolean
          amount: number
          created_at?: string
          created_by?: string | null
          currency?: string
          expense_kind?: string
          frequency?: string
          id?: string
          label: string
          last_generated_on?: string | null
          legacy_id?: string | null
          organization_id: string
          rubric?: string
          starts_on: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          yearly_change?: Json
          account_id?: string
          active?: boolean
          amount?: number
          created_at?: string
          created_by?: string | null
          currency?: string
          expense_kind?: string
          frequency?: string
          id?: string
          label?: string
          last_generated_on?: string | null
          legacy_id?: string | null
          organization_id?: string
          rubric?: string
          starts_on?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      fin_budget_lines: {
        Row: {
          months: number[] | null
          amount: number
          created_at: string
          created_by: string | null
          direction: string
          id: string
          line_key: string
          organization_id: string
          updated_at: string
          updated_by: string | null
          year: number
        }
        Insert: {
          months?: number[] | null
          amount?: number
          created_at?: string
          created_by?: string | null
          direction: string
          id?: string
          line_key: string
          organization_id: string
          updated_at?: string
          updated_by?: string | null
          year: number
        }
        Update: {
          months?: number[] | null
          amount?: number
          created_at?: string
          created_by?: string | null
          direction?: string
          id?: string
          line_key?: string
          organization_id?: string
          updated_at?: string
          updated_by?: string | null
          year?: number
        }
        Relationships: []
      }
      fin_request_files: {
        Row: {
          added_by: string | null
          added_by_name: string | null
          created_at: string
          data: string
          id: string
          name: string
          organization_id: string
          request_id: string
        }
        Insert: {
          added_by?: string | null
          added_by_name?: string | null
          created_at?: string
          data: string
          id?: string
          name: string
          organization_id: string
          request_id: string
        }
        Update: {
          added_by?: string | null
          added_by_name?: string | null
          created_at?: string
          data?: string
          id?: string
          name?: string
          organization_id?: string
          request_id?: string
        }
        Relationships: []
      }
      asset_photos: {
        Row: {
          asset_id: string
          organization_id: string
          data: string
        }
        Insert: {
          asset_id: string
          organization_id: string
          data: string
        }
        Update: {
          asset_id?: string
          organization_id?: string
          data?: string
        }
        Relationships: []
      }
      asset_plans: {
        Row: {
          id: string
          organization_id: string
          asset_id: string
          label: string
          every: number | null
          unit: string
          every_meter: number | null
          once: boolean
          last_on: string | null
          last_meter: number | null
          starts_on: string | null
          done_on: string | null
          lead: string | null
          active: boolean
          checklist: string[]
          cost: number | null
          currency: string
          created_at: string
          updated_at: string
          created_by: string | null
          updated_by: string | null
        }
        Insert: {
          id?: string
          organization_id: string
          asset_id: string
          label: string
          every?: number | null
          unit?: string
          every_meter?: number | null
          once?: boolean
          last_on?: string | null
          last_meter?: number | null
          starts_on?: string | null
          done_on?: string | null
          lead?: string | null
          active?: boolean
          checklist?: string[]
          cost?: number | null
          currency?: string
          created_at?: string
          updated_at?: string
          created_by?: string | null
          updated_by?: string | null
        }
        Update: {
          id?: string
          organization_id?: string
          asset_id?: string
          label?: string
          every?: number | null
          unit?: string
          every_meter?: number | null
          once?: boolean
          last_on?: string | null
          last_meter?: number | null
          starts_on?: string | null
          done_on?: string | null
          lead?: string | null
          active?: boolean
          checklist?: string[]
          cost?: number | null
          currency?: string
          created_at?: string
          updated_at?: string
          created_by?: string | null
          updated_by?: string | null
        }
        Relationships: []
      }
      asset_interventions: {
        Row: {
          id: string
          organization_id: string
          asset_id: string
          plan_id: string | null
          kind: string
          status: string
          on_date: string
          description: string
          provider: string | null
          cost: number | null
          currency: string
          stop_days: number | null
          meter: number | null
          checks: number[]
          already_paid: boolean
          created_at: string
          updated_at: string
          created_by: string | null
          updated_by: string | null
        }
        Insert: {
          id?: string
          organization_id: string
          asset_id: string
          plan_id?: string | null
          kind: string
          status: string
          on_date: string
          description: string
          provider?: string | null
          cost?: number | null
          currency?: string
          stop_days?: number | null
          meter?: number | null
          checks?: number[]
          already_paid?: boolean
          created_at?: string
          updated_at?: string
          created_by?: string | null
          updated_by?: string | null
        }
        Update: {
          id?: string
          organization_id?: string
          asset_id?: string
          plan_id?: string | null
          kind?: string
          status?: string
          on_date?: string
          description?: string
          provider?: string | null
          cost?: number | null
          currency?: string
          stop_days?: number | null
          meter?: number | null
          checks?: number[]
          already_paid?: boolean
          created_at?: string
          updated_at?: string
          created_by?: string | null
          updated_by?: string | null
        }
        Relationships: []
      }
      asset_readings: {
        Row: {
          id: string
          organization_id: string
          asset_id: string
          on_date: string
          started_at: string | null
          stopped_at: string | null
          meter: number
          usage: string
          litres: number | null
          litre_price: number | null
          currency: string
          oil: string | null
          operator: string | null
          checks_done: boolean | null
          notes: string | null
          created_at: string
          updated_at: string
          created_by: string | null
          updated_by: string | null
        }
        Insert: {
          id?: string
          organization_id: string
          asset_id: string
          on_date: string
          started_at?: string | null
          stopped_at?: string | null
          meter: number
          usage?: string
          litres?: number | null
          litre_price?: number | null
          currency?: string
          oil?: string | null
          operator?: string | null
          checks_done?: boolean | null
          notes?: string | null
          created_at?: string
          updated_at?: string
          created_by?: string | null
          updated_by?: string | null
        }
        Update: {
          id?: string
          organization_id?: string
          asset_id?: string
          on_date?: string
          started_at?: string | null
          stopped_at?: string | null
          meter?: number
          usage?: string
          litres?: number | null
          litre_price?: number | null
          currency?: string
          oil?: string | null
          operator?: string | null
          checks_done?: boolean | null
          notes?: string | null
          created_at?: string
          updated_at?: string
          created_by?: string | null
          updated_by?: string | null
        }
        Relationships: []
      }
      asset_parts: {
        Row: {
          id: string
          organization_id: string
          branch_id: string
          asset_id: string | null
          name: string
          part_number: string
          unit: string
          quantity: number
          minimum: number | null
          price: number | null
          currency: string
          supplier: string | null
          created_at: string
          updated_at: string
          created_by: string | null
          updated_by: string | null
        }
        Insert: {
          id?: string
          organization_id: string
          branch_id: string
          asset_id?: string | null
          name: string
          part_number?: string
          unit?: string
          quantity?: number
          minimum?: number | null
          price?: number | null
          currency?: string
          supplier?: string | null
          created_at?: string
          updated_at?: string
          created_by?: string | null
          updated_by?: string | null
        }
        Update: {
          id?: string
          organization_id?: string
          branch_id?: string
          asset_id?: string | null
          name?: string
          part_number?: string
          unit?: string
          quantity?: number
          minimum?: number | null
          price?: number | null
          currency?: string
          supplier?: string | null
          created_at?: string
          updated_at?: string
          created_by?: string | null
          updated_by?: string | null
        }
        Relationships: []
      }
      asset_parts_used: {
        Row: {
          id: string
          organization_id: string
          intervention_id: string
          part_id: string
          quantity: number
        }
        Insert: {
          id?: string
          organization_id: string
          intervention_id: string
          part_id: string
          quantity: number
        }
        Update: {
          id?: string
          organization_id?: string
          intervention_id?: string
          part_id?: string
          quantity?: number
        }
        Relationships: []
      }
      asset_fund_requests: {
        Row: {
          id: string
          organization_id: string
          branch_id: string
          need_key: string
          source: string
          asset_id: string | null
          subject: string
          amount: number | null
          currency: string
          beneficiary: string | null
          due_on: string | null
          justification: string | null
          status: string
          reason: string | null
          request_id: string | null
          decided_on: string | null
          decided_by_name: string | null
          created_at: string
          updated_at: string
          created_by: string | null
          updated_by: string | null
        }
        Insert: {
          id?: string
          organization_id: string
          branch_id: string
          need_key: string
          source: string
          asset_id?: string | null
          subject: string
          amount?: number | null
          currency?: string
          beneficiary?: string | null
          due_on?: string | null
          justification?: string | null
          status?: string
          reason?: string | null
          request_id?: string | null
          decided_on?: string | null
          decided_by_name?: string | null
          created_at?: string
          updated_at?: string
          created_by?: string | null
          updated_by?: string | null
        }
        Update: {
          id?: string
          organization_id?: string
          branch_id?: string
          need_key?: string
          source?: string
          asset_id?: string | null
          subject?: string
          amount?: number | null
          currency?: string
          beneficiary?: string | null
          due_on?: string | null
          justification?: string | null
          status?: string
          reason?: string | null
          request_id?: string | null
          decided_on?: string | null
          decided_by_name?: string | null
          created_at?: string
          updated_at?: string
          created_by?: string | null
          updated_by?: string | null
        }
        Relationships: []
      }
      church_activities: {
        Row: {
          id: string
          organization_id: string
          branch_id: string
          title: string
          category: string
          starts_on: string
          ends_on: string
          dates_to_confirm: boolean
          proposed: boolean
          status: string
          goal: string | null
          description: string | null
          theme: string | null
          place: string | null
          audience: string | null
          lead: string | null
          expected: number | null
          notes: string | null
          result_participants: number | null
          result_new: number | null
          result_cost: number | null
          result_good: string | null
          result_improve: string | null
          closed_on: string | null
          closed_by_name: string | null
          source_key: string | null
          created_at: string
          updated_at: string
          created_by: string | null
          updated_by: string | null
        }
        Insert: {
          id?: string
          organization_id: string
          branch_id: string
          title: string
          category: string
          starts_on: string
          ends_on: string
          dates_to_confirm?: boolean
          proposed?: boolean
          status?: string
          goal?: string | null
          description?: string | null
          theme?: string | null
          place?: string | null
          audience?: string | null
          lead?: string | null
          expected?: number | null
          notes?: string | null
          result_participants?: number | null
          result_new?: number | null
          result_cost?: number | null
          result_good?: string | null
          result_improve?: string | null
          closed_on?: string | null
          closed_by_name?: string | null
          source_key?: string | null
          created_at?: string
          updated_at?: string
          created_by?: string | null
          updated_by?: string | null
        }
        Update: {
          id?: string
          organization_id?: string
          branch_id?: string
          title?: string
          category?: string
          starts_on?: string
          ends_on?: string
          dates_to_confirm?: boolean
          proposed?: boolean
          status?: string
          goal?: string | null
          description?: string | null
          theme?: string | null
          place?: string | null
          audience?: string | null
          lead?: string | null
          expected?: number | null
          notes?: string | null
          result_participants?: number | null
          result_new?: number | null
          result_cost?: number | null
          result_good?: string | null
          result_improve?: string | null
          closed_on?: string | null
          closed_by_name?: string | null
          source_key?: string | null
          created_at?: string
          updated_at?: string
          created_by?: string | null
          updated_by?: string | null
        }
        Relationships: []
      }
      activity_speakers: {
        Row: {
          id: string
          organization_id: string
          activity_id: string
          name: string
          from_on: string | null
          to_on: string | null
          topic: string | null
          contact: string | null
        }
        Insert: {
          id?: string
          organization_id: string
          activity_id: string
          name: string
          from_on?: string | null
          to_on?: string | null
          topic?: string | null
          contact?: string | null
        }
        Update: {
          id?: string
          organization_id?: string
          activity_id?: string
          name?: string
          from_on?: string | null
          to_on?: string | null
          topic?: string | null
          contact?: string | null
        }
        Relationships: []
      }
      activity_lines: {
        Row: {
          id: string
          organization_id: string
          activity_id: string
          direction: string
          label: string
          amount: number
          position: number
        }
        Insert: {
          id?: string
          organization_id: string
          activity_id: string
          direction: string
          label: string
          amount: number
          position?: number
        }
        Update: {
          id?: string
          organization_id?: string
          activity_id?: string
          direction?: string
          label?: string
          amount?: number
          position?: number
        }
        Relationships: []
      }
      activity_tasks: {
        Row: {
          id: string
          organization_id: string
          activity_id: string
          label: string
          owner: string | null
          due_on: string | null
          done_on: string | null
          done_by_name: string | null
          reference: string | null
        }
        Insert: {
          id?: string
          organization_id: string
          activity_id: string
          label: string
          owner?: string | null
          due_on?: string | null
          done_on?: string | null
          done_by_name?: string | null
          reference?: string | null
        }
        Update: {
          id?: string
          organization_id?: string
          activity_id?: string
          label?: string
          owner?: string | null
          due_on?: string | null
          done_on?: string | null
          done_by_name?: string | null
          reference?: string | null
        }
        Relationships: []
      }
      activity_log: {
        Row: {
          id: string
          organization_id: string
          branch_id: string
          activity_id: string | null
          actor_name: string
          action: string
          detail: string
          created_at: string
        }
        Insert: {
          id?: string
          organization_id: string
          branch_id: string
          activity_id?: string | null
          actor_name: string
          action: string
          detail: string
          created_at?: string
        }
        Update: {
          id?: string
          organization_id?: string
          branch_id?: string
          activity_id?: string | null
          actor_name?: string
          action?: string
          detail?: string
          created_at?: string
        }
        Relationships: []
      }
      fin_supplier_payments: {
        Row: {
          asset_id: string | null
          amount: number
          branch_id: string
          created_at: string
          created_by: string | null
          currency: string
          due_on: string
          id: string
          label: string
          organization_id: string
          purchase: string
          request_id: string | null
          rubric: string
          sent_at: string | null
          sent_by_name: string | null
          set_aside_reason: string | null
          supplier: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          asset_id?: string | null
          amount: number
          branch_id: string
          created_at?: string
          created_by?: string | null
          currency?: string
          due_on: string
          id?: string
          label: string
          organization_id: string
          purchase: string
          request_id?: string | null
          rubric?: string
          sent_at?: string | null
          sent_by_name?: string | null
          set_aside_reason?: string | null
          supplier: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          asset_id?: string | null
          amount?: number
          branch_id?: string
          created_at?: string
          created_by?: string | null
          currency?: string
          due_on?: string
          id?: string
          label?: string
          organization_id?: string
          purchase?: string
          request_id?: string | null
          rubric?: string
          sent_at?: string | null
          sent_by_name?: string | null
          set_aside_reason?: string | null
          supplier?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      fin_mobile_numbers: {
        Row: { id: string; organization_id: string; branch_id: string; provider: string; phone: string; holder: string; account_id: string; is_active: boolean; created_at: string; updated_at: string; created_by: string | null; updated_by: string | null }
        Insert: never
        Update: never
        Relationships: []
      }
      direction_notes: {
        Row: {
          id: string
          organization_id: string
          addressed_to: string
          body: string
          author: string | null
          created_at: string
          updated_at: string
          created_by: string | null
          updated_by: string | null
        }
        Insert: {
          id?: string
          organization_id: string
          addressed_to?: string
          body: string
          author?: string | null
          created_at?: string
          updated_at?: string
          created_by?: string | null
          updated_by?: string | null
        }
        Update: {
          id?: string
          organization_id?: string
          addressed_to?: string
          body?: string
          author?: string | null
          created_at?: string
          updated_at?: string
          created_by?: string | null
          updated_by?: string | null
        }
        Relationships: []
      }
      fin_report_comments: {
        Row: {
          id: string
          organization_id: string
          from_on: string
          to_on: string
          line_key: string
          body: string
          written_by_name: string | null
          created_at: string
          updated_at: string
          created_by: string | null
          updated_by: string | null
        }
        Insert: {
          id?: string
          organization_id: string
          from_on: string
          to_on: string
          line_key: string
          body: string
          written_by_name?: string | null
          created_at?: string
          updated_at?: string
          created_by?: string | null
          updated_by?: string | null
        }
        Update: {
          id?: string
          organization_id?: string
          from_on?: string
          to_on?: string
          line_key?: string
          body?: string
          written_by_name?: string | null
          created_at?: string
          updated_at?: string
          created_by?: string | null
          updated_by?: string | null
        }
        Relationships: []
      }
      people_filters: {
        Row: {
          id: string
          organization_id: string
          name: string
          query: Json
          created_at: string
          updated_at: string
          created_by: string | null
          updated_by: string | null
        }
        Insert: {
          id?: string
          organization_id: string
          name: string
          query: Json
          created_at?: string
          updated_at?: string
          created_by?: string | null
          updated_by?: string | null
        }
        Update: {
          id?: string
          organization_id?: string
          name?: string
          query?: Json
          created_at?: string
          updated_at?: string
          created_by?: string | null
          updated_by?: string | null
        }
        Relationships: []
      }
      person_files: {
        Row: {
          id: string
          organization_id: string
          person_id: string
          name: string
          data: string
          added_by: string | null
          added_by_name: string | null
          created_at: string
        }
        Insert: {
          id?: string
          organization_id: string
          person_id: string
          name: string
          data: string
          added_by?: string | null
          added_by_name?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          organization_id?: string
          person_id?: string
          name?: string
          data?: string
          added_by?: string | null
          added_by_name?: string | null
          created_at?: string
        }
        Relationships: []
      }
      celebration_sends: {
        Row: {
          id: string
          organization_id: string
          person_id: string
          kind: string
          occurs_on: string
          sent_by: string | null
          sent_at: string
        }
        Insert: {
          id?: string
          organization_id: string
          person_id: string
          kind: string
          occurs_on: string
          sent_by?: string | null
          sent_at?: string
        }
        Update: {
          id?: string
          organization_id?: string
          person_id?: string
          kind?: string
          occurs_on?: string
          sent_by?: string | null
          sent_at?: string
        }
        Relationships: []
      }
      fin_team: {
        Row: {
          id: string
          organization_id: string
          post: string
          holder: string | null
          duty: string
          phone: string | null
          duties: string | null
          reports_to: string | null
          active: boolean
          position: number
          created_at: string
          updated_at: string
          created_by: string | null
          updated_by: string | null
        }
        Insert: {
          id?: string
          organization_id: string
          post: string
          holder?: string | null
          duty: string
          phone?: string | null
          duties?: string | null
          reports_to?: string | null
          active?: boolean
          position?: number
          created_at?: string
          updated_at?: string
          created_by?: string | null
          updated_by?: string | null
        }
        Update: {
          id?: string
          organization_id?: string
          post?: string
          holder?: string | null
          duty?: string
          phone?: string | null
          duties?: string | null
          reports_to?: string | null
          active?: boolean
          position?: number
          created_at?: string
          updated_at?: string
          created_by?: string | null
          updated_by?: string | null
        }
        Relationships: []
      }
      fin_entries: {
        Row: {
          bills: Json | null
          explained_on: string | null
          explained_by: string | null
          explanation: string | null
          first_rubric: string | null
          first_note: string | null
          account_id: string
          amount: number
          branch_id: string
          category: string
          created_at: string
          created_by: string | null
          currency: string
          direction: string
          entered_by: string | null
          entered_by_name: string | null
          entry_date: string
          id: string
          item_label: string | null
          legacy_id: string | null
          note: string | null
          organization_id: string
          person_id: string | null
          pledge_id: string | null
          project_id: string | null
          reject_reason: string | null
          rubric: string | null
          service_label: string | null
          source: string
          status: string
          transfer_group: string | null
          collection_id: string | null
          payment_method: string | null
          payment_provider: string | null
          payment_reference: string | null
          receipt_number: string | null
          request_id: string | null
          unjustified: boolean
          updated_at: string
          updated_by: string | null
          validated_at: string | null
          validated_by: string | null
          validated_by_name: string | null
        }
        Insert: {
          bills?: Json | null
          explained_on?: string | null
          explained_by?: string | null
          explanation?: string | null
          first_rubric?: string | null
          first_note?: string | null
          account_id: string
          amount: number
          branch_id?: string
          category: string
          created_at?: string
          created_by?: string | null
          currency: string
          direction: string
          entered_by?: string | null
          entered_by_name?: string | null
          entry_date: string
          id?: string
          item_label?: string | null
          legacy_id?: string | null
          note?: string | null
          organization_id: string
          person_id?: string | null
          pledge_id?: string | null
          project_id?: string | null
          reject_reason?: string | null
          rubric?: string | null
          service_label?: string | null
          source?: string
          status?: string
          transfer_group?: string | null
          collection_id?: string | null
          payment_method?: string | null
          payment_provider?: string | null
          payment_reference?: string | null
          receipt_number?: string | null
          request_id?: string | null
          unjustified?: boolean
          updated_at?: string
          updated_by?: string | null
          validated_at?: string | null
          validated_by?: string | null
          validated_by_name?: string | null
        }
        Update: {
          bills?: Json | null
          explained_on?: string | null
          explained_by?: string | null
          explanation?: string | null
          first_rubric?: string | null
          first_note?: string | null
          account_id?: string
          amount?: number
          branch_id?: string
          category?: string
          created_at?: string
          created_by?: string | null
          currency?: string
          direction?: string
          entered_by?: string | null
          entered_by_name?: string | null
          entry_date?: string
          id?: string
          item_label?: string | null
          legacy_id?: string | null
          note?: string | null
          organization_id?: string
          person_id?: string | null
          pledge_id?: string | null
          project_id?: string | null
          reject_reason?: string | null
          rubric?: string | null
          service_label?: string | null
          source?: string
          status?: string
          transfer_group?: string | null
          collection_id?: string | null
          payment_method?: string | null
          payment_provider?: string | null
          payment_reference?: string | null
          receipt_number?: string | null
          request_id?: string | null
          unjustified?: boolean
          updated_at?: string
          updated_by?: string | null
          validated_at?: string | null
          validated_by?: string | null
          validated_by_name?: string | null
        }
        Relationships: []
      }
      formation_checkins: {
        Row: {
          done_at: string
          id: string
          note: string | null
          organization_id: string
          participant_id: string
          step_id: string
        }
        Insert: {
          done_at?: string
          id?: string
          note?: string | null
          organization_id: string
          participant_id: string
          step_id: string
        }
        Update: {
          done_at?: string
          id?: string
          note?: string | null
          organization_id?: string
          participant_id?: string
          step_id?: string
        }
        Relationships: []
      }
      reading_plans: {
        Row: {
          branch_id: string | null
          kind: string
          reader_app: string | null
          translation: string | null
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          organization_id: string
          published_at: string | null
          starts_on: string
          status: string
          title: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          branch_id?: string | null
          kind?: string
          reader_app?: string | null
          translation?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          organization_id: string
          published_at?: string | null
          starts_on: string
          status?: string
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          branch_id?: string | null
          kind?: string
          reader_app?: string | null
          translation?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          organization_id?: string
          published_at?: string | null
          starts_on?: string
          status?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      reading_plan_days: {
        Row: {
          devotional: string | null
          prayer_point: string | null
          reflection_question: string | null
          created_at: string
          created_by: string | null
          day_number: number
          id: string
          note: string | null
          organization_id: string
          plan_id: string
          reference: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          devotional?: string | null
          prayer_point?: string | null
          reflection_question?: string | null
          created_at?: string
          created_by?: string | null
          day_number: number
          id?: string
          note?: string | null
          organization_id: string
          plan_id: string
          reference: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          devotional?: string | null
          prayer_point?: string | null
          reflection_question?: string | null
          created_at?: string
          created_by?: string | null
          day_number?: number
          id?: string
          note?: string | null
          organization_id?: string
          plan_id?: string
          reference?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      reading_enrollments: {
        Row: {
          branch_id: string
          created_at: string
          created_by: string | null
          enrolled_on: string
          id: string
          left_at: string | null
          organization_id: string
          person_id: string
          plan_id: string
          share_progress: boolean
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          branch_id?: string
          created_at?: string
          created_by?: string | null
          enrolled_on?: string
          id?: string
          left_at?: string | null
          organization_id: string
          person_id: string
          plan_id: string
          share_progress?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          branch_id?: string
          created_at?: string
          created_by?: string | null
          enrolled_on?: string
          id?: string
          left_at?: string | null
          organization_id?: string
          person_id?: string
          plan_id?: string
          share_progress?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      reading_completions: {
        Row: {
          completed_at: string
          day_number: number
          enrollment_id: string
          id: string
          organization_id: string
        }
        Insert: {
          completed_at?: string
          day_number: number
          enrollment_id: string
          id?: string
          organization_id: string
        }
        Update: {
          completed_at?: string
          day_number?: number
          enrollment_id?: string
          id?: string
          organization_id?: string
        }
        Relationships: []
      }
      reading_reflections: {
        Row: {
          body: string
          created_at: string
          day_number: number
          enrollment_id: string
          id: string
          organization_id: string
          updated_at: string
        }
        Insert: {
          body: string
          created_at?: string
          day_number: number
          enrollment_id: string
          id?: string
          organization_id: string
          updated_at?: string
        }
        Update: {
          body?: string
          created_at?: string
          day_number?: number
          enrollment_id?: string
          id?: string
          organization_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      reading_encouragements: {
        Row: {
          body_en: string | null
          body: string
          branch_id: string
          created_at: string
          id: string
          kind: string
          milestone: string | null
          organization_id: string
          person_id: string
          plan_id: string | null
          read_at: string | null
          sender_profile_id: string | null
        }
        Insert: {
          body_en?: string | null
          body: string
          branch_id: string
          created_at?: string
          id?: string
          kind?: string
          milestone?: string | null
          organization_id: string
          person_id: string
          plan_id?: string | null
          read_at?: string | null
          sender_profile_id?: string | null
        }
        Update: {
          body_en?: string | null
          body?: string
          branch_id?: string
          created_at?: string
          id?: string
          kind?: string
          milestone?: string | null
          organization_id?: string
          person_id?: string
          plan_id?: string | null
          read_at?: string | null
          sender_profile_id?: string | null
        }
        Relationships: []
      }
      service_items: {
        Row: {
          branch_id: string
          created_at: string
          created_by: string | null
          duration_minutes: number | null
          id: string
          item_type: string
          note: string | null
          organization_id: string
          person_id: string | null
          session_id: string
          sort_order: number
          title: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          branch_id?: string
          created_at?: string
          created_by?: string | null
          duration_minutes?: number | null
          id?: string
          item_type: string
          note?: string | null
          organization_id: string
          person_id?: string | null
          session_id: string
          sort_order?: number
          title?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          branch_id?: string
          created_at?: string
          created_by?: string | null
          duration_minutes?: number | null
          id?: string
          item_type?: string
          note?: string | null
          organization_id?: string
          person_id?: string | null
          session_id?: string
          sort_order?: number
          title?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      service_assignments: {
        Row: {
          branch_id: string
          created_at: string
          created_by: string | null
          id: string
          organization_id: string
          person_id: string
          responded_at: string | null
          response_note: string | null
          role: string
          session_id: string
          status: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          branch_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          organization_id: string
          person_id: string
          responded_at?: string | null
          response_note?: string | null
          role: string
          session_id: string
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          branch_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          organization_id?: string
          person_id?: string
          responded_at?: string | null
          response_note?: string | null
          role?: string
          session_id?: string
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      service_templates: {
        Row: {
          archived_at: string | null
          created_at: string
          created_by: string | null
          id: string
          items: Json
          name: string
          organization_id: string
          roles: Json
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          archived_at?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          items?: Json
          name: string
          organization_id: string
          roles?: Json
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          items?: Json
          name?: string
          organization_id?: string
          roles?: Json
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      volunteer_profiles: {
        Row: {
          archived_at: string | null
          availability: string | null
          branch_id: string
          created_at: string
          created_by: string | null
          id: string
          max_per_month: number | null
          organization_id: string
          person_id: string
          skills: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          archived_at?: string | null
          availability?: string | null
          branch_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          max_per_month?: number | null
          organization_id: string
          person_id: string
          skills?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          archived_at?: string | null
          availability?: string | null
          branch_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          max_per_month?: number | null
          organization_id?: string
          person_id?: string
          skills?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      child_care_notes: {
        Row: {
          allergies: string | null
          branch_id: string
          care_notes: string | null
          created_at: string
          created_by: string | null
          id: string
          organization_id: string
          person_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          allergies?: string | null
          branch_id?: string
          care_notes?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          organization_id: string
          person_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          allergies?: string | null
          branch_id?: string
          care_notes?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          organization_id?: string
          person_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      child_checkins: {
        Row: {
          branch_id: string
          checked_in_at: string
          checked_in_by: string | null
          child_person_id: string
          code_hash: string
          dropped_by_name: string | null
          id: string
          organization_id: string
          release_method: string | null
          released_at: string | null
          released_by: string | null
          released_to_name: string | null
          released_to_relationship_id: string | null
          session_id: string
          status: string
        }
        Insert: {
          branch_id: string
          checked_in_at?: string
          checked_in_by?: string | null
          child_person_id: string
          code_hash: string
          dropped_by_name?: string | null
          id?: string
          organization_id: string
          release_method?: string | null
          released_at?: string | null
          released_by?: string | null
          released_to_name?: string | null
          released_to_relationship_id?: string | null
          session_id: string
          status?: string
        }
        Update: {
          branch_id?: string
          checked_in_at?: string
          checked_in_by?: string | null
          child_person_id?: string
          code_hash?: string
          dropped_by_name?: string | null
          id?: string
          organization_id?: string
          release_method?: string | null
          released_at?: string | null
          released_by?: string | null
          released_to_name?: string | null
          released_to_relationship_id?: string | null
          session_id?: string
          status?: string
        }
        Relationships: []
      }
      child_pickup_attempts: {
        Row: {
          actor_profile_id: string | null
          branch_id: string
          checkin_id: string
          collector_name: string | null
          created_at: string
          id: string
          organization_id: string
          outcome: string
          reason: string | null
          relationship_id: string | null
        }
        Insert: {
          actor_profile_id?: string | null
          branch_id: string
          checkin_id: string
          collector_name?: string | null
          created_at?: string
          id?: string
          organization_id: string
          outcome: string
          reason?: string | null
          relationship_id?: string | null
        }
        Update: {
          actor_profile_id?: string | null
          branch_id?: string
          checkin_id?: string
          collector_name?: string | null
          created_at?: string
          id?: string
          organization_id?: string
          outcome?: string
          reason?: string | null
          relationship_id?: string | null
        }
        Relationships: []
      }
      child_incidents: {
        Row: {
          action_taken: string | null
          branch_id: string
          child_person_id: string
          created_at: string
          description: string
          id: string
          occurred_on: string
          organization_id: string
          reported_by: string | null
        }
        Insert: {
          action_taken?: string | null
          branch_id?: string
          child_person_id: string
          created_at?: string
          description: string
          id?: string
          occurred_on?: string
          organization_id: string
          reported_by?: string | null
        }
        Update: {
          action_taken?: string | null
          branch_id?: string
          child_person_id?: string
          created_at?: string
          description?: string
          id?: string
          occurred_on?: string
          organization_id?: string
          reported_by?: string | null
        }
        Relationships: []
      }
      resources: {
        Row: {
          archived_at: string | null
          branch_id: string
          condition: string
          created_at: string
          created_by: string | null
          id: string
          kind: string
          name: string
          note: string | null
          organization_id: string
          owner_note: string | null
          responsible_person_id: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          archived_at?: string | null
          branch_id: string
          condition?: string
          created_at?: string
          created_by?: string | null
          id?: string
          kind: string
          name: string
          note?: string | null
          organization_id: string
          owner_note?: string | null
          responsible_person_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          archived_at?: string | null
          branch_id?: string
          condition?: string
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          name?: string
          note?: string | null
          organization_id?: string
          owner_note?: string | null
          responsible_person_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      resource_bookings: {
        Row: {
          branch_id: string
          created_at: string
          created_by: string | null
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          ends_at: string
          event_id: string | null
          id: string
          organization_id: string
          purpose: string
          requested_by: string | null
          resource_id: string
          starts_at: string
          status: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          branch_id?: string
          created_at?: string
          created_by?: string | null
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          ends_at: string
          event_id?: string | null
          id?: string
          organization_id: string
          purpose: string
          requested_by?: string | null
          resource_id: string
          starts_at: string
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          branch_id?: string
          created_at?: string
          created_by?: string | null
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          ends_at?: string
          event_id?: string | null
          id?: string
          organization_id?: string
          purpose?: string
          requested_by?: string | null
          resource_id?: string
          starts_at?: string
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      maintenance_records: {
        Row: {
          branch_id: string
          condition_after: string | null
          created_at: string
          created_by: string | null
          description: string
          done_on: string | null
          due_on: string | null
          id: string
          organization_id: string
          resource_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          branch_id?: string
          condition_after?: string | null
          created_at?: string
          created_by?: string | null
          description: string
          done_on?: string | null
          due_on?: string | null
          id?: string
          organization_id: string
          resource_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          branch_id?: string
          condition_after?: string | null
          created_at?: string
          created_by?: string | null
          description?: string
          done_on?: string | null
          due_on?: string | null
          id?: string
          organization_id?: string
          resource_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      operational_tasks: {
        Row: {
          assigned_person_id: string | null
          branch_id: string
          category: string
          completed_at: string | null
          completed_by: string | null
          created_at: string
          created_by: string | null
          details: string | null
          due_on: string | null
          event_id: string | null
          id: string
          organization_id: string
          status: string
          title: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          assigned_person_id?: string | null
          branch_id: string
          category?: string
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          created_by?: string | null
          details?: string | null
          due_on?: string | null
          event_id?: string | null
          id?: string
          organization_id: string
          status?: string
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          assigned_person_id?: string | null
          branch_id?: string
          category?: string
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          created_by?: string | null
          details?: string | null
          due_on?: string | null
          event_id?: string | null
          id?: string
          organization_id?: string
          status?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      prayer_requests: {
        Row: {
          prayer_campaign_id: string | null
          assigned_at: string | null
          assigned_profile_id: string | null
          branch_id: string
          category: string
          closed_at: string | null
          confidentiality: string
          created_at: string
          created_by: string | null
          description: string | null
          follow_up_on: string | null
          id: string
          organization_id: string
          outcome_note: string | null
          person_id: string | null
          preferred_follow_up: string
          requester_name: string | null
          source: string
          status: string
          submitted_by: string | null
          title: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          prayer_campaign_id?: string | null
          assigned_at?: string | null
          assigned_profile_id?: string | null
          branch_id: string
          category?: string
          closed_at?: string | null
          confidentiality?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          follow_up_on?: string | null
          id?: string
          organization_id: string
          outcome_note?: string | null
          person_id?: string | null
          preferred_follow_up?: string
          requester_name?: string | null
          source?: string
          status?: string
          submitted_by?: string | null
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          prayer_campaign_id?: string | null
          assigned_at?: string | null
          assigned_profile_id?: string | null
          branch_id?: string
          category?: string
          closed_at?: string | null
          confidentiality?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          follow_up_on?: string | null
          id?: string
          organization_id?: string
          outcome_note?: string | null
          person_id?: string | null
          preferred_follow_up?: string
          requester_name?: string | null
          source?: string
          status?: string
          submitted_by?: string | null
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      pastoral_cases: {
        Row: {
          branch_id: string
          category: string
          classification: string
          closed_at: string | null
          id: string
          lead_profile_id: string
          next_follow_up_on: string | null
          opened_at: string
          organization_id: string
          person_id: string
          prayer_request_id: string | null
          reference: string
          status: string
          summary: string | null
          updated_at: string
        }
        Insert: {
          branch_id: string
          category?: string
          classification?: string
          closed_at?: string | null
          id?: string
          lead_profile_id: string
          next_follow_up_on?: string | null
          opened_at?: string
          organization_id: string
          person_id: string
          prayer_request_id?: string | null
          reference: string
          status?: string
          summary?: string | null
          updated_at?: string
        }
        Update: {
          branch_id?: string
          category?: string
          classification?: string
          closed_at?: string | null
          id?: string
          lead_profile_id?: string
          next_follow_up_on?: string | null
          opened_at?: string
          organization_id?: string
          person_id?: string
          prayer_request_id?: string | null
          reference?: string
          status?: string
          summary?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      counseling_appointments: {
        Row: {
          branch_id: string
          cancel_reason: string | null
          case_id: string | null
          counselor_profile_id: string | null
          created_at: string
          created_by: string | null
          ends_at: string | null
          id: string
          location: string | null
          meeting_link: string | null
          mode: string
          organization_id: string
          person_id: string
          preferred_times: string | null
          requested_by: string | null
          rescheduled_count: number
          starts_at: string | null
          status: string
          topic: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          branch_id: string
          cancel_reason?: string | null
          case_id?: string | null
          counselor_profile_id?: string | null
          created_at?: string
          created_by?: string | null
          ends_at?: string | null
          id?: string
          location?: string | null
          meeting_link?: string | null
          mode?: string
          organization_id: string
          person_id: string
          preferred_times?: string | null
          requested_by?: string | null
          rescheduled_count?: number
          starts_at?: string | null
          status?: string
          topic?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          branch_id?: string
          cancel_reason?: string | null
          case_id?: string | null
          counselor_profile_id?: string | null
          created_at?: string
          created_by?: string | null
          ends_at?: string | null
          id?: string
          location?: string | null
          meeting_link?: string | null
          mode?: string
          organization_id?: string
          person_id?: string
          preferred_times?: string | null
          requested_by?: string | null
          rescheduled_count?: number
          starts_at?: string | null
          status?: string
          topic?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      counseling_appointment_notes: {
        Row: {
          appointment_id: string
          author_id: string
          body: string
          created_at: string
          id: string
          organization_id: string
        }
        Insert: {
          appointment_id: string
          author_id?: string
          body: string
          created_at?: string
          id?: string
          organization_id: string
        }
        Update: {
          appointment_id?: string
          author_id?: string
          body?: string
          created_at?: string
          id?: string
          organization_id?: string
        }
        Relationships: []
      }
      counselor_availability: {
        Row: {
          branch_id: string
          created_at: string
          created_by: string | null
          ends: string
          id: string
          mode: string
          organization_id: string
          profile_id: string
          starts: string
          updated_at: string
          updated_by: string | null
          weekday: number
        }
        Insert: {
          branch_id: string
          created_at?: string
          created_by?: string | null
          ends: string
          id?: string
          mode?: string
          organization_id: string
          profile_id: string
          starts: string
          updated_at?: string
          updated_by?: string | null
          weekday: number
        }
        Update: {
          branch_id?: string
          created_at?: string
          created_by?: string | null
          ends?: string
          id?: string
          mode?: string
          organization_id?: string
          profile_id?: string
          starts?: string
          updated_at?: string
          updated_by?: string | null
          weekday?: number
        }
        Relationships: []
      }
      discipleship_pathways: {
        Row: {
          archived_at: string | null
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          name: string
          organization_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          archived_at?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          name: string
          organization_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          name?: string
          organization_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      pathway_stages: {
        Row: {
          activities: string | null
          created_at: string
          created_by: string | null
          id: string
          objectives: string | null
          organization_id: string
          pathway_id: string
          sort_order: number
          title: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          activities?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          objectives?: string | null
          organization_id: string
          pathway_id: string
          sort_order?: number
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          activities?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          objectives?: string | null
          organization_id?: string
          pathway_id?: string
          sort_order?: number
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      pathway_enrollments: {
        Row: {
          branch_id: string
          completed_at: string | null
          created_at: string
          created_by: string | null
          id: string
          mentor_person_id: string | null
          organization_id: string
          pathway_id: string
          person_id: string
          started_on: string
          status: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          branch_id: string
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          mentor_person_id?: string | null
          organization_id: string
          pathway_id: string
          person_id: string
          started_on?: string
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          branch_id?: string
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          mentor_person_id?: string | null
          organization_id?: string
          pathway_id?: string
          person_id?: string
          started_on?: string
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      stage_completions: {
        Row: {
          completed_on: string
          created_at: string
          enrollment_id: string
          id: string
          note: string | null
          organization_id: string
          recorded_by: string | null
          stage_id: string
        }
        Insert: {
          completed_on?: string
          created_at?: string
          enrollment_id: string
          id?: string
          note?: string | null
          organization_id: string
          recorded_by?: string | null
          stage_id: string
        }
        Update: {
          completed_on?: string
          created_at?: string
          enrollment_id?: string
          id?: string
          note?: string | null
          organization_id?: string
          recorded_by?: string | null
          stage_id?: string
        }
        Relationships: []
      }
      small_groups: {
        Row: {
          archived_at: string | null
          branch_id: string
          created_at: string
          created_by: string | null
          id: string
          leader_person_id: string | null
          meeting_day: string | null
          name: string
          organization_id: string
          place: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          archived_at?: string | null
          branch_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          leader_person_id?: string | null
          meeting_day?: string | null
          name: string
          organization_id: string
          place?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          archived_at?: string | null
          branch_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          leader_person_id?: string | null
          meeting_day?: string | null
          name?: string
          organization_id?: string
          place?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      small_group_members: {
        Row: {
          created_at: string
          created_by: string | null
          group_id: string
          id: string
          joined_on: string
          left_on: string | null
          organization_id: string
          person_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          group_id: string
          id?: string
          joined_on?: string
          left_on?: string | null
          organization_id: string
          person_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          group_id?: string
          id?: string
          joined_on?: string
          left_on?: string | null
          organization_id?: string
          person_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      small_group_meetings: {
        Row: {
          created_at: string
          created_by: string | null
          group_id: string
          held_on: string
          id: string
          notes: string | null
          organization_id: string
          starts_at: string | null
          topic: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          group_id: string
          held_on: string
          id?: string
          notes?: string | null
          organization_id: string
          starts_at?: string | null
          topic?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          group_id?: string
          held_on?: string
          id?: string
          notes?: string | null
          organization_id?: string
          starts_at?: string | null
          topic?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      small_group_attendance: {
        Row: {
          created_at: string
          id: string
          meeting_id: string
          organization_id: string
          person_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          meeting_id: string
          organization_id: string
          person_id: string
        }
        Update: {
          created_at?: string
          id?: string
          meeting_id?: string
          organization_id?: string
          person_id?: string
        }
        Relationships: []
      }
      pastoral_referrals: {
        Row: {
          branch_id: string
          closed_at: string | null
          created_at: string
          created_by: string | null
          group_id: string | null
          id: string
          kind: string
          message: string | null
          organization_id: string
          person_id: string
          raised_by: string | null
          status: string
          taken_at: string | null
          taken_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          branch_id: string
          closed_at?: string | null
          created_at?: string
          created_by?: string | null
          group_id?: string | null
          id?: string
          kind?: string
          message?: string | null
          organization_id: string
          person_id: string
          raised_by?: string | null
          status?: string
          taken_at?: string | null
          taken_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          branch_id?: string
          closed_at?: string | null
          created_at?: string
          created_by?: string | null
          group_id?: string | null
          id?: string
          kind?: string
          message?: string | null
          organization_id?: string
          person_id?: string
          raised_by?: string | null
          status?: string
          taken_at?: string | null
          taken_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      care_rules: {
        Row: {
          created_at: string
          created_by: string | null
          days_after: number
          enabled: boolean
          id: string
          organization_id: string
          trigger: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          days_after?: number
          enabled?: boolean
          id?: string
          organization_id: string
          trigger: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          days_after?: number
          enabled?: boolean
          id?: string
          organization_id?: string
          trigger?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      care_reminders: {
        Row: {
          assigned_profile_id: string | null
          branch_id: string
          closed_at: string | null
          closed_by: string | null
          created_at: string
          due_on: string
          id: string
          organization_id: string
          person_id: string
          restricted: boolean
          source_id: string
          source_type: string
          status: string
          trigger: string
          updated_at: string
        }
        Insert: {
          assigned_profile_id?: string | null
          branch_id: string
          closed_at?: string | null
          closed_by?: string | null
          created_at?: string
          due_on: string
          id?: string
          organization_id: string
          person_id: string
          restricted?: boolean
          source_id: string
          source_type: string
          status?: string
          trigger: string
          updated_at?: string
        }
        Update: {
          assigned_profile_id?: string | null
          branch_id?: string
          closed_at?: string | null
          closed_by?: string | null
          created_at?: string
          due_on?: string
          id?: string
          organization_id?: string
          person_id?: string
          restricted?: boolean
          source_id?: string
          source_type?: string
          status?: string
          trigger?: string
          updated_at?: string
        }
        Relationships: []
      }
      pastor_call_reminders: {
        Row: {
          call_at: string | null
          call_on: string
          created_at: string
          created_by: string | null
          done_at: string | null
          id: string
          name: string
          organization_id: string
          owner_profile_id: string
          person_id: string | null
          phone: string | null
          reason: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          call_at?: string | null
          call_on: string
          created_at?: string
          created_by?: string | null
          done_at?: string | null
          id?: string
          name: string
          organization_id: string
          owner_profile_id?: string
          person_id?: string | null
          phone?: string | null
          reason?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          call_at?: string | null
          call_on?: string
          created_at?: string
          created_by?: string | null
          done_at?: string | null
          id?: string
          name?: string
          organization_id?: string
          owner_profile_id?: string
          person_id?: string | null
          phone?: string | null
          reason?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      pastor_calendar_entries: {
        Row: {
          created_at: string
          created_by: string | null
          ends_at: string
          id: string
          invitation_id: string | null
          kind: string
          note: string | null
          organization_id: string
          owner_profile_id: string
          place: string | null
          starts_at: string
          title: string
          updated_at: string
          updated_by: string | null
          visibility: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          ends_at: string
          id?: string
          invitation_id?: string | null
          kind?: string
          note?: string | null
          organization_id: string
          owner_profile_id: string
          place?: string | null
          starts_at: string
          title: string
          updated_at?: string
          updated_by?: string | null
          visibility?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          ends_at?: string
          id?: string
          invitation_id?: string | null
          kind?: string
          note?: string | null
          organization_id?: string
          owner_profile_id?: string
          place?: string | null
          starts_at?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
          visibility?: string
        }
        Relationships: []
      }
      pastor_calendar_delegates: {
        Row: {
          can_book: boolean
          detail: string
          until_on: string | null
          created_at: string
          created_by: string | null
          delegate_profile_id: string
          id: string
          organization_id: string
          owner_profile_id: string
          revoked_at: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          can_book?: boolean
          detail?: string
          until_on?: string | null
          created_at?: string
          created_by?: string | null
          delegate_profile_id: string
          id?: string
          organization_id: string
          owner_profile_id: string
          revoked_at?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          can_book?: boolean
          detail?: string
          until_on?: string | null
          created_at?: string
          created_by?: string | null
          delegate_profile_id?: string
          id?: string
          organization_id?: string
          owner_profile_id?: string
          revoked_at?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      ministry_year_plans: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          created_at: string
          created_by: string | null
          id: string
          objectives: string | null
          organization_id: string
          status: string
          theme: string
          updated_at: string
          updated_by: string | null
          year: number
        }
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          objectives?: string | null
          organization_id: string
          status?: string
          theme: string
          updated_at?: string
          updated_by?: string | null
          year: number
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          objectives?: string | null
          organization_id?: string
          status?: string
          theme?: string
          updated_at?: string
          updated_by?: string | null
          year?: number
        }
        Relationships: []
      }
      ministry_year_plan_items: {
        Row: {
          created_at: string
          created_by: string | null
          focus: string | null
          id: string
          month: number
          organization_id: string
          plan_id: string
          series: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          focus?: string | null
          id?: string
          month: number
          organization_id: string
          plan_id: string
          series?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          focus?: string | null
          id?: string
          month?: number
          organization_id?: string
          plan_id?: string
          series?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      guest_speakers: {
        Row: {
          archived_at: string | null
          church: string | null
          created_at: string
          created_by: string | null
          email: string | null
          id: string
          name: string
          note: string | null
          organization_id: string
          phone: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          archived_at?: string | null
          church?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          id?: string
          name: string
          note?: string | null
          organization_id: string
          phone?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          archived_at?: string | null
          church?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          id?: string
          name?: string
          note?: string | null
          organization_id?: string
          phone?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      preaching_schedule: {
        Row: {
          branch_id: string
          created_at: string
          created_by: string | null
          guest_speaker_id: string | null
          id: string
          organization_id: string
          passage: string | null
          preacher_person_id: string | null
          series: string | null
          service_date: string
          service_label: string
          status: string
          title: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          branch_id: string
          created_at?: string
          created_by?: string | null
          guest_speaker_id?: string | null
          id?: string
          organization_id: string
          passage?: string | null
          preacher_person_id?: string | null
          series?: string | null
          service_date: string
          service_label?: string
          status?: string
          title?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          branch_id?: string
          created_at?: string
          created_by?: string | null
          guest_speaker_id?: string | null
          id?: string
          organization_id?: string
          passage?: string | null
          preacher_person_id?: string | null
          series?: string | null
          service_date?: string
          service_label?: string
          status?: string
          title?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      preaching_invitations: {
        Row: {
          counterpart: string
          created_at: string
          created_by: string | null
          direction: string
          end_date: string | null
          event_date: string
          guest_speaker_id: string | null
          id: string
          note: string | null
          organization_id: string
          pastor_profile_id: string | null
          place: string | null
          status: string
          theme: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          counterpart: string
          created_at?: string
          created_by?: string | null
          direction: string
          end_date?: string | null
          event_date: string
          guest_speaker_id?: string | null
          id?: string
          note?: string | null
          organization_id: string
          pastor_profile_id?: string | null
          place?: string | null
          status?: string
          theme?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          counterpart?: string
          created_at?: string
          created_by?: string | null
          direction?: string
          end_date?: string | null
          event_date?: string
          guest_speaker_id?: string | null
          id?: string
          note?: string | null
          organization_id?: string
          pastor_profile_id?: string | null
          place?: string | null
          status?: string
          theme?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      preaching_invitation_events: {
        Row: {
          actor_profile_id: string | null
          from_status: string | null
          id: string
          invitation_id: string
          occurred_at: string
          organization_id: string
          to_status: string
        }
        Insert: {
          actor_profile_id?: string | null
          from_status?: string | null
          id?: string
          invitation_id: string
          occurred_at?: string
          organization_id: string
          to_status: string
        }
        Update: {
          actor_profile_id?: string | null
          from_status?: string | null
          id?: string
          invitation_id?: string
          occurred_at?: string
          organization_id?: string
          to_status?: string
        }
        Relationships: []
      }
      sermon_drafts: {
        Row: {
          archived_at: string | null
          body: string
          created_at: string
          created_by: string | null
          id: string
          language: string
          organization_id: string
          owner_profile_id: string
          passage: string | null
          preach_on: string | null
          series: string | null
          status: string
          theme: string | null
          title: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          archived_at?: string | null
          body?: string
          created_at?: string
          created_by?: string | null
          id?: string
          language?: string
          organization_id: string
          owner_profile_id?: string
          passage?: string | null
          preach_on?: string | null
          series?: string | null
          status?: string
          theme?: string | null
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          archived_at?: string | null
          body?: string
          created_at?: string
          created_by?: string | null
          id?: string
          language?: string
          organization_id?: string
          owner_profile_id?: string
          passage?: string | null
          preach_on?: string | null
          series?: string | null
          status?: string
          theme?: string | null
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      sermon_draft_versions: {
        Row: {
          body: string
          draft_id: string
          id: string
          organization_id: string
          saved_at: string
          title: string
        }
        Insert: {
          body: string
          draft_id: string
          id?: string
          organization_id: string
          saved_at?: string
          title: string
        }
        Update: {
          body?: string
          draft_id?: string
          id?: string
          organization_id?: string
          saved_at?: string
          title?: string
        }
        Relationships: []
      }
      baptisms: {
        Row: {
          archived_at: string | null
          archived_by: string | null
          baptized_on: string
          branch_id: string
          certificate_number: string | null
          created_at: string
          created_by: string | null
          id: string
          note: string | null
          officiant: string | null
          organization_id: string
          person_id: string
          place: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          archived_at?: string | null
          archived_by?: string | null
          baptized_on: string
          branch_id?: string
          certificate_number?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          officiant?: string | null
          organization_id: string
          person_id: string
          place?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          archived_at?: string | null
          archived_by?: string | null
          baptized_on?: string
          branch_id?: string
          certificate_number?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          officiant?: string | null
          organization_id?: string
          person_id?: string
          place?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      membership_applications: {
        Row: {
          applied_on: string
          branch_id: string
          created_at: string
          created_by: string | null
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          id: string
          note: string | null
          organization_id: string
          person_id: string
          status: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          applied_on?: string
          branch_id?: string
          created_at?: string
          created_by?: string | null
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          id?: string
          note?: string | null
          organization_id: string
          person_id: string
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          applied_on?: string
          branch_id?: string
          created_at?: string
          created_by?: string | null
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          id?: string
          note?: string | null
          organization_id?: string
          person_id?: string
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      membership_requests: {
        Row: {
          details: Json
          acknowledged_at: string | null
          refusal_reason: string | null
          branch_id: string
          created_at: string
          created_by: string | null
          decided_at: string | null
          decided_by: string | null
          email: string | null
          first_name: string
          id: string
          last_name: string
          message: string | null
          organization_id: string
          person_id: string | null
          phone: string
          status: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          details?: Json
          acknowledged_at?: string | null
          refusal_reason?: string | null
          branch_id: string
          created_at?: string
          created_by?: string | null
          decided_at?: string | null
          decided_by?: string | null
          email?: string | null
          first_name: string
          id?: string
          last_name: string
          message?: string | null
          organization_id: string
          person_id?: string | null
          phone: string
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          details?: Json
          acknowledged_at?: string | null
          refusal_reason?: string | null
          branch_id?: string
          created_at?: string
          created_by?: string | null
          decided_at?: string | null
          decided_by?: string | null
          email?: string | null
          first_name?: string
          id?: string
          last_name?: string
          message?: string | null
          organization_id?: string
          person_id?: string | null
          phone?: string
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      person_field_definitions: {
        Row: {
          archived_at: string | null
          created_at: string
          created_by: string | null
          field_type: string
          id: string
          key: string
          label: Json
          options: Json
          organization_id: string
          sort_order: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          archived_at?: string | null
          created_at?: string
          created_by?: string | null
          field_type?: string
          id?: string
          key: string
          label: Json
          options?: Json
          organization_id: string
          sort_order?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          created_by?: string | null
          field_type?: string
          id?: string
          key?: string
          label?: Json
          options?: Json
          organization_id?: string
          sort_order?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      person_relationships: {
        Row: {
          archived_at: string | null
          archived_by: string | null
          branch_id: string
          created_at: string
          created_by: string | null
          id: string
          is_authorized_guardian: boolean
          is_emergency_contact: boolean
          kind: string
          note: string | null
          organization_id: string
          person_id: string
          related_name: string | null
          related_person_id: string | null
          related_phone: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          archived_at?: string | null
          archived_by?: string | null
          branch_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_authorized_guardian?: boolean
          is_emergency_contact?: boolean
          kind: string
          note?: string | null
          organization_id: string
          person_id: string
          related_name?: string | null
          related_person_id?: string | null
          related_phone?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          archived_at?: string | null
          archived_by?: string | null
          branch_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_authorized_guardian?: boolean
          is_emergency_contact?: boolean
          kind?: string
          note?: string | null
          organization_id?: string
          person_id?: string
          related_name?: string | null
          related_person_id?: string | null
          related_phone?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      event_site_info: {
        Row: { event_id: string; organization_id: string; poster: string | null; poster_updated_at: string | null; theme: string | null; speakers: string | null; verse: string | null; verse_ref: string | null; schedule: string | null; invitation: string | null; created_at: string; updated_at: string; created_by: string | null; updated_by: string | null }
        Insert: { event_id: string; organization_id: string; poster?: string | null; poster_updated_at?: string | null; theme?: string | null; speakers?: string | null; verse?: string | null; verse_ref?: string | null; schedule?: string | null; invitation?: string | null; created_at?: string; updated_at?: string; created_by?: string | null; updated_by?: string | null }
        Update: { event_id?: string; organization_id?: string; poster?: string | null; poster_updated_at?: string | null; theme?: string | null; speakers?: string | null; verse?: string | null; verse_ref?: string | null; schedule?: string | null; invitation?: string | null; created_at?: string; updated_at?: string; created_by?: string | null; updated_by?: string | null }
        Relationships: []
      }
      church_pastors: {
        Row: { id: string; organization_id: string; branch_id: string | null; name: string; sort_order: number; archived_at: string | null; created_at: string; updated_at: string; created_by: string | null; updated_by: string | null }
        Insert: { id?: string; organization_id: string; branch_id?: string | null; name: string; sort_order?: number; archived_at?: string | null; created_at?: string; updated_at?: string; created_by?: string | null; updated_by?: string | null }
        Update: { id?: string; organization_id?: string; branch_id?: string | null; name?: string; sort_order?: number; archived_at?: string | null; created_at?: string; updated_at?: string; created_by?: string | null; updated_by?: string | null }
        Relationships: []
      }
      pastoral_comments: {
        Row: { id: string; organization_id: string; branch_id: string; person_id: string | null; external_name: string | null; comment_on: string; label: string; body: string; interview_id: string | null; author_name: string | null; author_profile_id: string | null; created_at: string; updated_at: string; created_by: string | null; updated_by: string | null }
        Insert: { id?: string; organization_id: string; branch_id: string; person_id?: string | null; external_name?: string | null; comment_on?: string; label: string; body: string; interview_id?: string | null; author_name?: string | null; author_profile_id?: string | null; created_at?: string; updated_at?: string; created_by?: string | null; updated_by?: string | null }
        Update: { id?: string; organization_id?: string; branch_id?: string; person_id?: string | null; external_name?: string | null; comment_on?: string; label?: string; body?: string; interview_id?: string | null; author_name?: string | null; author_profile_id?: string | null; created_at?: string; updated_at?: string; created_by?: string | null; updated_by?: string | null }
        Relationships: [
          { foreignKeyName: "pastoral_comments_organization_id_person_id_fkey"; columns: ["organization_id", "person_id"]; isOneToOne: false; referencedRelation: "persons"; referencedColumns: ["organization_id", "id"] }
        ]
      }
      pastoral_comment_versions: {
        Row: { id: string; organization_id: string; comment_id: string; comment_on: string; label: string; body: string; replaced_at: string }
        Insert: { id?: string; organization_id: string; comment_id: string; comment_on: string; label: string; body: string; replaced_at?: string }
        Update: { id?: string; organization_id?: string; comment_id?: string; comment_on?: string; label?: string; body?: string; replaced_at?: string }
        Relationships: [
          { foreignKeyName: "pastoral_comment_versions_comment_id_fkey"; columns: ["comment_id"]; isOneToOne: false; referencedRelation: "pastoral_comments"; referencedColumns: ["id"] }
        ]
      }
      pastoral_needs: {
        Row: { id: string; organization_id: string; name: string; name_key: string; created_at: string; updated_at: string; created_by: string | null; updated_by: string | null }
        Insert: { id?: string; organization_id: string; name: string; name_key: string; created_at?: string; updated_at?: string; created_by?: string | null; updated_by?: string | null }
        Update: { id?: string; organization_id?: string; name?: string; name_key?: string; created_at?: string; updated_at?: string; created_by?: string | null; updated_by?: string | null }
        Relationships: []
      }
      pastoral_need_people: {
        Row: { id: string; organization_id: string; branch_id: string; need_id: string; person_id: string | null; external_name: string | null; status: string; resolved_on: string | null; created_at: string; updated_at: string; created_by: string | null; updated_by: string | null }
        Insert: { id?: string; organization_id: string; branch_id: string; need_id: string; person_id?: string | null; external_name?: string | null; status?: string; resolved_on?: string | null; created_at?: string; updated_at?: string; created_by?: string | null; updated_by?: string | null }
        Update: { id?: string; organization_id?: string; branch_id?: string; need_id?: string; person_id?: string | null; external_name?: string | null; status?: string; resolved_on?: string | null; created_at?: string; updated_at?: string; created_by?: string | null; updated_by?: string | null }
        Relationships: [
          { foreignKeyName: "pastoral_need_people_organization_id_person_id_fkey"; columns: ["organization_id", "person_id"]; isOneToOne: false; referencedRelation: "persons"; referencedColumns: ["organization_id", "id"] }
        ]
      }
      pastoral_assignments: {
        Row: { id: string; organization_id: string; branch_id: string; person_id: string | null; external_name: string | null; need_id: string | null; assignee_profile_id: string; assigned_by: string; instruction: string; show_need: boolean; due_on: string | null; status: string; closed_at: string | null; created_at: string; updated_at: string; created_by: string | null; updated_by: string | null }
        Insert: { id?: string; organization_id: string; branch_id: string; person_id?: string | null; external_name?: string | null; need_id?: string | null; assignee_profile_id: string; assigned_by: string; instruction: string; show_need?: boolean; due_on?: string | null; status?: string; closed_at?: string | null; created_at?: string; updated_at?: string; created_by?: string | null; updated_by?: string | null }
        Update: { id?: string; organization_id?: string; branch_id?: string; person_id?: string | null; external_name?: string | null; need_id?: string | null; assignee_profile_id?: string; assigned_by?: string; instruction?: string; show_need?: boolean; due_on?: string | null; status?: string; closed_at?: string | null; created_at?: string; updated_at?: string; created_by?: string | null; updated_by?: string | null }
        Relationships: [
          { foreignKeyName: "pastoral_assignments_organization_id_person_id_fkey"; columns: ["organization_id", "person_id"]; isOneToOne: false; referencedRelation: "persons"; referencedColumns: ["organization_id", "id"] }
        ]
      }
      pastoral_assignment_news: {
        Row: { id: string; organization_id: string; assignment_id: string; author_profile_id: string; author_name: string; body: string; created_at: string }
        Insert: { id?: string; organization_id: string; assignment_id: string; author_profile_id: string; author_name: string; body: string; created_at?: string }
        Update: { id?: string; organization_id?: string; assignment_id?: string; author_profile_id?: string; author_name?: string; body?: string; created_at?: string }
        Relationships: []
      }
      interview_bookings: {
        Row: { id: string; organization_id: string; branch_id: string; person_id: string | null; external_name: string | null; phone: string | null; email: string | null; occupation: string | null; district: string | null; home_church: string | null; wants_to_join: boolean; booked_on: string; booked_time: string | null; counselor_name: string | null; topic: string | null; source: string; status: string; arrived_at: string | null; started_at: string | null; started_by: string | null; finished_at: string | null; interview_id: string | null; created_at: string; updated_at: string; created_by: string | null; updated_by: string | null }
        Insert: { id?: string; organization_id: string; branch_id: string; person_id?: string | null; external_name?: string | null; phone?: string | null; email?: string | null; occupation?: string | null; district?: string | null; home_church?: string | null; wants_to_join?: boolean; booked_on: string; booked_time?: string | null; counselor_name?: string | null; topic?: string | null; source: string; status?: string; arrived_at?: string | null; started_at?: string | null; started_by?: string | null; finished_at?: string | null; interview_id?: string | null; created_at?: string; updated_at?: string; created_by?: string | null; updated_by?: string | null }
        Update: { id?: string; organization_id?: string; branch_id?: string; person_id?: string | null; external_name?: string | null; phone?: string | null; email?: string | null; occupation?: string | null; district?: string | null; home_church?: string | null; wants_to_join?: boolean; booked_on?: string; booked_time?: string | null; counselor_name?: string | null; topic?: string | null; source?: string; status?: string; arrived_at?: string | null; started_at?: string | null; started_by?: string | null; finished_at?: string | null; interview_id?: string | null; created_at?: string; updated_at?: string; created_by?: string | null; updated_by?: string | null }
        Relationships: []
      }
      pastoral_interviews: {
        Row: {
          id: string; organization_id: string; branch_id: string; person_id: string | null; external_name: string | null
          interview_on: string; interview_time: string | null; counselor_name: string | null; counselor_profile_id: string | null
          next_followup_on: string | null; notes: string | null; sheet: Json; topic: string | null; status: string | null
          source: string; archived_at: string | null; archived_by: string | null; created_at: string; updated_at: string
          created_by: string | null; updated_by: string | null
        }
        Insert: {
          id?: string; organization_id: string; branch_id: string; person_id?: string | null; external_name?: string | null
          interview_on: string; interview_time?: string | null; counselor_name?: string | null; counselor_profile_id?: string | null
          next_followup_on?: string | null; notes?: string | null; sheet?: Json; topic?: string | null; status?: string | null
          source?: string; archived_at?: string | null; archived_by?: string | null; created_at?: string; updated_at?: string
          created_by?: string | null; updated_by?: string | null
        }
        Update: {
          id?: string; organization_id?: string; branch_id?: string; person_id?: string | null; external_name?: string | null
          interview_on?: string; interview_time?: string | null; counselor_name?: string | null; counselor_profile_id?: string | null
          next_followup_on?: string | null; notes?: string | null; sheet?: Json; topic?: string | null; status?: string | null
          source?: string; archived_at?: string | null; archived_by?: string | null; created_at?: string; updated_at?: string
          created_by?: string | null; updated_by?: string | null
        }
        Relationships: [
          { foreignKeyName: "pastoral_interviews_organization_id_person_id_fkey"; columns: ["organization_id", "person_id"]; isOneToOne: false; referencedRelation: "persons"; referencedColumns: ["organization_id", "id"] }
        ]
      }
      persons: {
        Row: {
          address: string | null
          archived_at: string | null
          archived_by: string | null
          created_at: string
          created_by: string | null
          date_of_birth: string | null
          married_on: string | null
          email: string | null
          first_name: string
          gender: string | null
          household_id: string | null
          custom_fields: Json
          household_role: string | null
          id: string
          last_name: string
          organization_id: string
          other_names: string | null
          person_type: string
          phone: string | null
          photo_path: string | null
          preferred_locale: string | null
          primary_branch_id: string
          profile_id: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          address?: string | null
          archived_at?: string | null
          archived_by?: string | null
          created_at?: string
          created_by?: string | null
          date_of_birth?: string | null
          married_on?: string | null
          email?: string | null
          first_name: string
          gender?: string | null
          household_id?: string | null
          custom_fields?: Json
          household_role?: string | null
          id?: string
          last_name: string
          organization_id: string
          other_names?: string | null
          person_type?: string
          phone?: string | null
          photo_path?: string | null
          preferred_locale?: string | null
          primary_branch_id: string
          profile_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          address?: string | null
          archived_at?: string | null
          archived_by?: string | null
          created_at?: string
          created_by?: string | null
          date_of_birth?: string | null
          married_on?: string | null
          email?: string | null
          first_name?: string
          gender?: string | null
          household_id?: string | null
          custom_fields?: Json
          household_role?: string | null
          id?: string
          last_name?: string
          organization_id?: string
          other_names?: string | null
          person_type?: string
          phone?: string | null
          photo_path?: string | null
          preferred_locale?: string | null
          primary_branch_id?: string
          profile_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      plan_modules: {
        Row: {
          created_at: string
          module_code: string
          plan_id: string
        }
        Insert: {
          created_at?: string
          module_code: string
          plan_id: string
        }
        Update: {
          created_at?: string
          module_code?: string
          plan_id?: string
        }
        Relationships: []
      }
      plans: {
        Row: {
          billing_interval: string | null
          code: string
          created_at: string
          created_by: string | null
          description: Json | null
          id: string
          is_active: boolean
          name: Json
          price_amount: number | null
          price_currency: string | null
          sort_order: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          billing_interval?: string | null
          code: string
          created_at?: string
          created_by?: string | null
          description?: Json | null
          id?: string
          is_active?: boolean
          name: Json
          price_amount?: number | null
          price_currency?: string | null
          sort_order?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          billing_interval?: string | null
          code?: string
          created_at?: string
          created_by?: string | null
          description?: Json | null
          id?: string
          is_active?: boolean
          name?: Json
          price_amount?: number | null
          price_currency?: string | null
          sort_order?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string
          display_name: string | null
          id: string
          last_seen_at: string | null
          locale: string
          status: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          display_name?: string | null
          id: string
          last_seen_at?: string | null
          locale?: string
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          display_name?: string | null
          id?: string
          last_seen_at?: string | null
          locale?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      regions: {
        Row: {
          archived_at: string | null
          code: string
          created_at: string
          created_by: string | null
          id: string
          name: string
          organization_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          archived_at?: string | null
          code: string
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          organization_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          archived_at?: string | null
          code?: string
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          organization_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      role_assignments: {
        Row: {
          branch_id: string | null
          created_at: string
          created_by: string | null
          granted_by: string | null
          id: string
          ministry_id: string | null
          organization_id: string | null
          profile_id: string
          region_id: string | null
          revoked_at: string | null
          revoked_by: string | null
          role_id: string
          scope_type: string
          updated_at: string
          updated_by: string | null
          valid_from: string
          valid_to: string | null
        }
        Insert: {
          branch_id?: string | null
          created_at?: string
          created_by?: string | null
          granted_by?: string | null
          id?: string
          ministry_id?: string | null
          organization_id?: string | null
          profile_id: string
          region_id?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          role_id: string
          scope_type: string
          updated_at?: string
          updated_by?: string | null
          valid_from?: string
          valid_to?: string | null
        }
        Update: {
          branch_id?: string | null
          created_at?: string
          created_by?: string | null
          granted_by?: string | null
          id?: string
          ministry_id?: string | null
          organization_id?: string | null
          profile_id?: string
          region_id?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          role_id?: string
          scope_type?: string
          updated_at?: string
          updated_by?: string | null
          valid_from?: string
          valid_to?: string | null
        }
        Relationships: []
      }
      role_permissions: {
        Row: {
          created_at: string
          created_by: string | null
          organization_id: string | null
          permission_code: string
          role_id: string
          scope_ceiling: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          organization_id?: string | null
          permission_code: string
          role_id: string
          scope_ceiling?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          organization_id?: string | null
          permission_code?: string
          role_id?: string
          scope_ceiling?: string | null
        }
        Relationships: []
      }
      roles: {
        Row: {
          archived_at: string | null
          code: string
          created_at: string
          created_by: string | null
          id: string
          is_system: boolean
          max_scope: string
          name: Json
          organization_id: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          archived_at?: string | null
          code: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_system?: boolean
          max_scope: string
          name: Json
          organization_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          archived_at?: string | null
          code?: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_system?: boolean
          max_scope?: string
          name?: Json
          organization_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      sermon_series: {
        Row: {
          archived_at: string | null
          created_at: string
          created_by: string | null
          description: Json | null
          id: string
          organization_id: string
          published_at: string | null
          slug: string
          status: Database["public"]["Enums"]["content_status"]
          title: Json
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          archived_at?: string | null
          created_at?: string
          created_by?: string | null
          description?: Json | null
          id?: string
          organization_id: string
          published_at?: string | null
          slug: string
          status?: Database["public"]["Enums"]["content_status"]
          title: Json
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          created_by?: string | null
          description?: Json | null
          id?: string
          organization_id?: string
          published_at?: string | null
          slug?: string
          status?: Database["public"]["Enums"]["content_status"]
          title?: Json
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      sermons: {
        Row: {
          archived_at: string | null
          audio_url: string | null
          branch_id: string | null
          created_at: string
          created_by: string | null
          description: Json | null
          id: string
          language: string
          organization_id: string
          preached_on: string | null
          published_at: string | null
          scripture_refs: string[]
          series_id: string | null
          slug: string
          speaker_name: string | null
          status: Database["public"]["Enums"]["content_status"]
          thumbnail_media_id: string | null
          title: Json
          topics: string[]
          updated_at: string
          updated_by: string | null
          video_url: string | null
        }
        Insert: {
          archived_at?: string | null
          audio_url?: string | null
          branch_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: Json | null
          id?: string
          language?: string
          organization_id: string
          preached_on?: string | null
          published_at?: string | null
          scripture_refs?: string[]
          series_id?: string | null
          slug: string
          speaker_name?: string | null
          status?: Database["public"]["Enums"]["content_status"]
          thumbnail_media_id?: string | null
          title: Json
          topics?: string[]
          updated_at?: string
          updated_by?: string | null
          video_url?: string | null
        }
        Update: {
          archived_at?: string | null
          audio_url?: string | null
          branch_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: Json | null
          id?: string
          language?: string
          organization_id?: string
          preached_on?: string | null
          published_at?: string | null
          scripture_refs?: string[]
          series_id?: string | null
          slug?: string
          speaker_name?: string | null
          status?: Database["public"]["Enums"]["content_status"]
          thumbnail_media_id?: string | null
          title?: Json
          topics?: string[]
          updated_at?: string
          updated_by?: string | null
          video_url?: string | null
        }
        Relationships: []
      }
      service_schedules: {
        Row: {
          branch_id: string | null
          created_at: string
          created_by: string | null
          end_time: string | null
          id: string
          is_active: boolean
          is_main: boolean
          label: Json | null
          organization_id: string
          position: number
          start_time: string
          updated_at: string
          updated_by: string | null
          weekday: number
        }
        Insert: {
          branch_id?: string | null
          created_at?: string
          created_by?: string | null
          end_time?: string | null
          id?: string
          is_active?: boolean
          is_main?: boolean
          label?: Json | null
          organization_id: string
          position?: number
          start_time: string
          updated_at?: string
          updated_by?: string | null
          weekday: number
        }
        Update: {
          branch_id?: string | null
          created_at?: string
          created_by?: string | null
          end_time?: string | null
          id?: string
          is_active?: boolean
          is_main?: boolean
          label?: Json | null
          organization_id?: string
          position?: number
          start_time?: string
          updated_at?: string
          updated_by?: string | null
          weekday?: number
        }
        Relationships: []
      }
      settings: {
        Row: {
          branch_id: string | null
          created_at: string
          created_by: string | null
          id: string
          key: string
          organization_id: string
          updated_at: string
          updated_by: string | null
          value: Json
        }
        Insert: {
          branch_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          key: string
          organization_id: string
          updated_at?: string
          updated_by?: string | null
          value: Json
        }
        Update: {
          branch_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          key?: string
          organization_id?: string
          updated_at?: string
          updated_by?: string | null
          value?: Json
        }
        Relationships: []
      }
      website_navigation: {
        Row: {
          created_at: string
          created_by: string | null
          href: string
          id: string
          is_visible: boolean
          label: Json
          location: string
          organization_id: string
          position: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          href: string
          id?: string
          is_visible?: boolean
          label: Json
          location: string
          organization_id: string
          position?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          href?: string
          id?: string
          is_visible?: boolean
          label?: Json
          location?: string
          organization_id?: string
          position?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      website_pages: {
        Row: {
          archived_at: string | null
          body: Json | null
          branch_id: string | null
          created_at: string
          created_by: string | null
          excerpt: Json | null
          id: string
          noindex: boolean
          og_image_media_id: string | null
          organization_id: string
          page_type: string
          publish_at: string | null
          published_at: string | null
          seo_description: Json | null
          seo_title: Json | null
          slug: string
          status: Database["public"]["Enums"]["content_status"]
          title: Json
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          archived_at?: string | null
          body?: Json | null
          branch_id?: string | null
          created_at?: string
          created_by?: string | null
          excerpt?: Json | null
          id?: string
          noindex?: boolean
          og_image_media_id?: string | null
          organization_id: string
          page_type?: string
          publish_at?: string | null
          published_at?: string | null
          seo_description?: Json | null
          seo_title?: Json | null
          slug: string
          status?: Database["public"]["Enums"]["content_status"]
          title: Json
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          archived_at?: string | null
          body?: Json | null
          branch_id?: string | null
          created_at?: string
          created_by?: string | null
          excerpt?: Json | null
          id?: string
          noindex?: boolean
          og_image_media_id?: string | null
          organization_id?: string
          page_type?: string
          publish_at?: string | null
          published_at?: string | null
          seo_description?: Json | null
          seo_title?: Json | null
          slug?: string
          status?: Database["public"]["Enums"]["content_status"]
          title?: Json
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      website_sections: {
        Row: {
          code: string
          content: Json
          created_at: string
          created_by: string | null
          id: string
          is_visible: boolean
          organization_id: string
          position: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          code: string
          content?: Json
          created_at?: string
          created_by?: string | null
          id?: string
          is_visible?: boolean
          organization_id: string
          position?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          code?: string
          content?: Json
          created_at?: string
          created_by?: string | null
          id?: string
          is_visible?: boolean
          organization_id?: string
          position?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      worship_attendance: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          ministry_id: string
          organization_id: string
          person_id: string
          rehearsal_id: string
          state: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          ministry_id: string
          organization_id: string
          person_id: string
          rehearsal_id: string
          state: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          ministry_id?: string
          organization_id?: string
          person_id?: string
          rehearsal_id?: string
          state?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      worship_practice: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          ministry_id: string
          note: string | null
          organization_id: string
          song_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          ministry_id: string
          note?: string | null
          organization_id: string
          song_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          ministry_id?: string
          note?: string | null
          organization_id?: string
          song_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      worship_programme_songs: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          lead_person_id: string | null
          ministry_id: string
          moment: string
          note: string | null
          organization_id: string
          programme_id: string
          song_id: string
          song_key: string | null
          sort_order: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          lead_person_id?: string | null
          ministry_id: string
          moment?: string
          note?: string | null
          organization_id: string
          programme_id: string
          song_id: string
          song_key?: string | null
          sort_order?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          lead_person_id?: string | null
          ministry_id?: string
          moment?: string
          note?: string | null
          organization_id?: string
          programme_id?: string
          song_id?: string
          song_key?: string | null
          sort_order?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      worship_programme_team: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          ministry_id: string
          organization_id: string
          part: string
          person_id: string
          programme_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          ministry_id: string
          organization_id: string
          part: string
          person_id: string
          programme_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          ministry_id?: string
          organization_id?: string
          part?: string
          person_id?: string
          programme_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      worship_programmes: {
        Row: {
          created_at: string
          created_by: string | null
          decided_at: string | null
          decided_by: string | null
          decided_by_name: string | null
          decision_note: string | null
          held_on: string
          id: string
          kind: string
          ministry_id: string
          note: string | null
          organization_id: string
          starts_at: string | null
          status: string
          submitted_at: string | null
          submitted_by: string | null
          title: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          decided_at?: string | null
          decided_by?: string | null
          decided_by_name?: string | null
          decision_note?: string | null
          held_on: string
          id?: string
          kind?: string
          ministry_id: string
          note?: string | null
          organization_id: string
          starts_at?: string | null
          status?: string
          submitted_at?: string | null
          submitted_by?: string | null
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          decided_at?: string | null
          decided_by?: string | null
          decided_by_name?: string | null
          decision_note?: string | null
          held_on?: string
          id?: string
          kind?: string
          ministry_id?: string
          note?: string | null
          organization_id?: string
          starts_at?: string | null
          status?: string
          submitted_at?: string | null
          submitted_by?: string | null
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      worship_rehearsals: {
        Row: {
          cancelled: boolean
          created_at: string
          created_by: string | null
          ends_at: string | null
          held_on: string
          id: string
          label: string | null
          location: string | null
          ministry_id: string
          note: string | null
          organization_id: string
          slot_id: string | null
          starts_at: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          cancelled?: boolean
          created_at?: string
          created_by?: string | null
          ends_at?: string | null
          held_on: string
          id?: string
          label?: string | null
          location?: string | null
          ministry_id: string
          note?: string | null
          organization_id: string
          slot_id?: string | null
          starts_at?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          cancelled?: boolean
          created_at?: string
          created_by?: string | null
          ends_at?: string | null
          held_on?: string
          id?: string
          label?: string | null
          location?: string | null
          ministry_id?: string
          note?: string | null
          organization_id?: string
          slot_id?: string | null
          starts_at?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      worship_settings: {
        Row: {
          approver: string
          created_at: string
          created_by: string | null
          ministry_id: string
          organization_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          approver?: string
          created_at?: string
          created_by?: string | null
          ministry_id: string
          organization_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          approver?: string
          created_at?: string
          created_by?: string | null
          ministry_id?: string
          organization_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      worship_slots: {
        Row: {
          created_at: string
          created_by: string | null
          ends_at: string | null
          from_on: string
          id: string
          label: string | null
          location: string | null
          ministry_id: string
          organization_id: string
          starts_at: string
          until_on: string | null
          updated_at: string
          updated_by: string | null
          weekday: number
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          ends_at?: string | null
          from_on?: string
          id?: string
          label?: string | null
          location?: string | null
          ministry_id: string
          organization_id: string
          starts_at: string
          until_on?: string | null
          updated_at?: string
          updated_by?: string | null
          weekday: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          ends_at?: string | null
          from_on?: string
          id?: string
          label?: string | null
          location?: string | null
          ministry_id?: string
          organization_id?: string
          starts_at?: string
          until_on?: string | null
          updated_at?: string
          updated_by?: string | null
          weekday?: number
        }
        Relationships: []
      }
      worship_song_files: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          mime: string
          ministry_id: string
          organization_id: string
          part: string
          song_id: string
          storage_path: string
          title: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          mime: string
          ministry_id: string
          organization_id: string
          part?: string
          song_id: string
          storage_path: string
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          mime?: string
          ministry_id?: string
          organization_id?: string
          part?: string
          song_id?: string
          storage_path?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      worship_songs: {
        Row: {
          archived_at: string | null
          author: string | null
          chords: string | null
          created_at: string
          created_by: string | null
          id: string
          language: string | null
          link: string | null
          lyrics: string | null
          ministry_id: string
          note: string | null
          organization_id: string
          song_key: string | null
          tempo: number | null
          title: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          archived_at?: string | null
          author?: string | null
          chords?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          language?: string | null
          link?: string | null
          lyrics?: string | null
          ministry_id: string
          note?: string | null
          organization_id: string
          song_key?: string | null
          tempo?: number | null
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          archived_at?: string | null
          author?: string | null
          chords?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          language?: string | null
          link?: string | null
          lyrics?: string | null
          ministry_id?: string
          note?: string | null
          organization_id?: string
          song_key?: string | null
          tempo?: number | null
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      worship_access: { Args: { p_ministry: string }; Returns: Json }
      worship_programme_act: { Args: { p_programme: string; p_act: string; p_note?: string | null }; Returns: string }
      worship_rehearsal_open: { Args: { p_slot: string; p_on: string }; Returns: string }
      comm_save_settings: { Args: { p_organization_id: string; p_sender_name: string; p_from_email: string | null; p_reply_to: string | null; p_site_url: string | null; p_email_enabled: boolean; p_daily_cap: number }; Returns: undefined }
      comm_my_preferences: { Args: { p_organization_id: string }; Returns: { topic: string; channel: string; granted: boolean; recorded_at: string | null }[] }
      comm_set_my_consent: { Args: { p_organization_id: string; p_topic: string; p_channel: string; p_granted: boolean }; Returns: undefined }
      comm_record_consent: { Args: { p_person: string; p_topic: string; p_channel: string; p_granted: boolean; p_captured_via: string }; Returns: undefined }
      comm_save_message: { Args: { p_id: string | null; p_organization_id: string; p_audience: string; p_branch: string | null; p_ministry: string | null; p_group: string | null; p_class: string | null; p_person_types: string[] | null; p_topic: string; p_subject: string; p_body: string; p_channels: string[]; p_scheduled_for: string | null; p_people: string[] | null }; Returns: string }
      comm_submit_message: { Args: { p_message: string }; Returns: string }
      comm_decide_message: { Args: { p_message: string; p_decision: string; p_reason: string | null }; Returns: string }
      comm_cancel_message: { Args: { p_message: string }; Returns: undefined }
      comm_stop_message: { Args: { p_message: string }; Returns: number }
      comm_mark_read: { Args: { p_ids: string[] | null }; Returns: number }
      comm_email_invitation: { Args: { p_kind: string; p_token: string; p_link: string }; Returns: string }
      comm_unsubscribe: { Args: { p_token: string; p_all: boolean }; Returns: Json }
      comm_dashboard: { Args: { p_organization_id: string }; Returns: Json }
      ev_save_settings: { Args: { p_organization_id: string; p_finance_account: string | null; p_public_registration: boolean }; Returns: undefined }
      ev_create_event: {
        Args: { p_organization_id: string; p_branch: string; p_church_wide: boolean; p_title_fr: string | null; p_title_en: string | null; p_venue: string | null
                p_starts_at: string; p_ends_at: string | null; p_is_public: boolean; p_kind: string; p_ministry: string | null }
        Returns: string
      }
      ev_plan_event: { Args: { p_event: string; p_branch: string; p_kind: string }; Returns: string }
      ev_save_plan: {
        Args: { p_plan: string; p_title_fr: string | null; p_title_en: string | null; p_venue: string | null; p_starts_at: string | null; p_ends_at: string | null
                p_is_public: boolean; p_kind: string; p_organiser_name: string | null; p_expected: number | null; p_mode: string; p_opens: string | null
                p_closes: string | null; p_capacity: number | null; p_waitlist: boolean; p_max_guests: number; p_fee: number; p_currency: string }
        Returns: undefined
      }
      ev_add_programme: { Args: { p_plan: string; p_starts_at: string | null; p_title: string; p_speaker: string | null; p_note: string | null }; Returns: string }
      ev_remove_programme: { Args: { p_item: string }; Returns: undefined }
      ev_add_budget_line: { Args: { p_plan: string; p_direction: string; p_label: string; p_amount: number; p_currency: string }; Returns: string }
      ev_remove_budget_line: { Args: { p_line: string }; Returns: undefined }
      ev_add_team: { Args: { p_plan: string; p_person: string; p_role: string }; Returns: string }
      ev_remove_team: { Args: { p_member: string }; Returns: undefined }
      ev_answer_team: { Args: { p_member: string; p_accept: boolean }; Returns: undefined }
      ev_submit_plan: { Args: { p_plan: string }; Returns: undefined }
      ev_decide_plan: { Args: { p_plan: string; p_decision: string; p_reason: string | null }; Returns: string }
      ev_cancel_plan: { Args: { p_plan: string }; Returns: undefined }
      ev_close_plan: { Args: { p_plan: string; p_summary: string | null }; Returns: undefined }
      ev_request_booking: { Args: { p_plan: string; p_resource: string; p_starts: string; p_ends: string }; Returns: string }
      ev_add_task: { Args: { p_plan: string; p_category: string; p_title: string; p_person: string | null; p_due: string | null }; Returns: string }
      ev_register_me: { Args: { p_plan: string; p_guests: number }; Returns: Json }
      ev_register_staff: {
        Args: { p_plan: string; p_person: string | null; p_first: string | null; p_last: string | null; p_phone: string | null; p_email: string | null; p_guests: number }
        Returns: string
      }
      ev_cancel_registration: { Args: { p_registration: string }; Returns: undefined }
      ev_check_in: { Args: { p_plan: string; p_code: string | null; p_registration: string | null }; Returns: Json }
      ev_undo_check_in: { Args: { p_registration: string }; Returns: undefined }
      ev_record_payment: {
        Args: { p_registration: string; p_amount: number; p_currency: string; p_received_on: string; p_method: string; p_reference: string | null }
        Returns: string
      }
      ev_dashboard: { Args: { p_organization_id: string }; Returns: Json }
      ev_plan_summary: { Args: { p_plan: string }; Returns: Json }
      ev_member_events: { Args: { p_organization_id: string }; Returns: Json }
      ev_public_registration: { Args: { p_slug: string; p_event_slug: string }; Returns: Json }
      ev_register_public: {
        Args: { p_slug: string; p_event_slug: string; p_first_name: string; p_last_name: string; p_phone: string | null; p_email: string | null
                p_guests: number; p_consent: boolean; p_trap?: string | null }
        Returns: Json
      }
      ev_ticket: { Args: { p_code: string }; Returns: Json }
      gov_doc_create: { Args: { p_organization_id: string; p_branch_id: string | null; p_kind: string; p_title: string; p_description: string | null; p_access_level: string; p_effective_on: string | null; p_review_on: string | null; p_expires_on: string | null; p_owner_name: string | null }; Returns: string }
      gov_doc_update: { Args: { p_document: string; p_title: string; p_description: string | null; p_access_level: string; p_effective_on: string | null; p_review_on: string | null; p_expires_on: string | null; p_owner_name: string | null }; Returns: undefined }
      gov_doc_readers_set: { Args: { p_document: string; p_profiles: string[] }; Returns: undefined }
      gov_doc_add_version: { Args: { p_document: string; p_note: string | null; p_body: string | null; p_file_name: string | null; p_mime_type: string | null; p_size: number | null }; Returns: Json }
      gov_doc_drop_draft: { Args: { p_version: string }; Returns: undefined }
      gov_doc_approve: { Args: { p_version: string }; Returns: undefined }
      gov_doc_archive: { Args: { p_document: string }; Returns: undefined }
      gov_meeting_save: { Args: { p_meeting: string | null; p_organization_id: string; p_branch_id: string | null; p_body: string; p_title: string; p_starts_at: string; p_ends_at: string | null; p_location: string | null; p_online_link: string | null; p_confidential: boolean; p_quorum: number | null }; Returns: string }
      gov_meeting_invite: { Args: { p_meeting: string; p_person: string; p_role: string }; Returns: string }
      gov_meeting_uninvite: { Args: { p_invitee: string }; Returns: undefined }
      gov_meeting_answer: { Args: { p_meeting: string; p_answer: string }; Returns: undefined }
      gov_agenda_add: { Args: { p_meeting: string; p_title: string; p_presenter: string | null }; Returns: string }
      gov_agenda_remove: { Args: { p_item: string }; Returns: undefined }
      gov_agenda_note: { Args: { p_item: string; p_notes: string | null }; Returns: undefined }
      gov_meeting_attendance: { Args: { p_invitee: string; p_attendance: string }; Returns: undefined }
      gov_meeting_close: { Args: { p_meeting: string; p_status: string; p_reason: string | null }; Returns: undefined }
      gov_minutes_save: { Args: { p_meeting: string; p_minutes: string }; Returns: undefined }
      gov_minutes_approve: { Args: { p_meeting: string }; Returns: undefined }
      gov_resolution_add: { Args: { p_meeting: string; p_title: string; p_text: string; p_for: number | null; p_against: number | null; p_abstain: number | null; p_outcome: string }; Returns: string }
      gov_resolution_remove: { Args: { p_resolution: string }; Returns: undefined }
      gov_action_add: { Args: { p_meeting: string; p_resolution: string | null; p_title: string; p_person: string | null; p_due_on: string | null }; Returns: string }
      gov_action_update: { Args: { p_action: string; p_status: string; p_note: string | null }; Returns: undefined }
      gov_my_meetings: { Args: { p_organization_id: string }; Returns: Json }
      gov_save_settings: { Args: { p_organization_id: string; p_jurisdiction: string | null; p_access_review_months: number; p_alert_days: number }; Returns: undefined }
      gov_compliance_save: { Args: { p_item: string | null; p_organization_id: string; p_branch_id: string | null; p_jurisdiction: string | null; p_area: string; p_title: string; p_requirement: string | null; p_authority: string | null; p_legal_reference: string | null; p_frequency: string; p_owner: string | null; p_next_due_on: string | null; p_status: string | null; p_document: string | null }; Returns: string }
      gov_compliance_check: { Args: { p_item: string; p_done_on: string; p_result: string; p_note: string | null; p_evidence: string | null }; Returns: undefined }
      gov_doc_reviewed: { Args: { p_document: string; p_done_on: string; p_next_review_on: string | null; p_note: string | null }; Returns: undefined }
      gov_retention_save: { Args: { p_rule: string | null; p_organization_id: string; p_category: string; p_description: string | null; p_keep_years: number | null; p_keep_rule: string | null; p_after: string; p_basis: string | null }; Returns: string }
      gov_retention_remove: { Args: { p_rule: string }; Returns: undefined }
      gov_access_review_record: { Args: { p_organization_id: string; p_note: string | null }; Returns: string }
      gov_approval_controls: { Args: { p_organization_id: string }; Returns: Json }
      gov_compliance_overview: { Args: { p_organization_id: string }; Returns: Json }
      gov_risk_save: { Args: { p_risk: string | null; p_organization_id: string; p_branch_id: string | null; p_title: string; p_description: string | null; p_category: string; p_likelihood: number; p_impact: number; p_mitigation: string | null; p_owner: string | null; p_review_on: string | null; p_status: string | null }; Returns: string }
      gov_risk_review: { Args: { p_risk: string; p_likelihood: number; p_impact: number; p_status: string; p_note: string | null; p_next_review_on: string | null }; Returns: undefined }
      gov_asset_save: { Args: { p_asset: string | null; p_organization_id: string; p_branch_id: string | null; p_category: string; p_name: string; p_description: string | null; p_location: string | null; p_ownership: string; p_title_reference: string | null; p_acquired_on: string | null; p_value: number | null; p_currency: string | null; p_valued_on: string | null; p_insurance_expires_on: string | null; p_condition: string; p_status: string; p_responsible: string | null; p_resource: string | null; p_ownership_document: string | null }; Returns: string }
      gov_asset_event: { Args: { p_asset: string; p_kind: string; p_occurred_on: string; p_description: string; p_cost: number | null; p_currency: string | null }; Returns: string }
      gov_analytics: { Args: { p_organization_id: string; p_metric: string; p_grain: string; p_from: string; p_to: string; p_group: string | null; p_branch_id: string | null; p_ministry_id: string | null }; Returns: Json }
      gov_dashboard_more: { Args: { p_organization_id: string; p_branch_id: string | null; p_from: string; p_to: string }; Returns: Json }
      gov_report_save: { Args: { p_report: string | null; p_organization_id: string; p_name: string; p_description: string | null; p_metrics: string[]; p_grain: string; p_period: string; p_date_from: string | null; p_date_to: string | null; p_group_by: string; p_branch_id: string | null; p_ministry_id: string | null; p_shared: boolean; p_schedule: string }; Returns: string }
      gov_report_remove: { Args: { p_report: string }; Returns: undefined }
      gov_dashboard: { Args: { p_organization_id: string; p_branch_id: string | null; p_from: string; p_to: string }; Returns: Json }
      gov_access_register: { Args: { p_organization_id: string }; Returns: Json }
      gov_grantable_roles: { Args: { p_organization_id: string }; Returns: Json }
      gov_audit: { Args: { p_organization_id: string; p_area: string | null; p_actor: string | null; p_from: string; p_to: string; p_page: number }; Returns: Json }
      gov_access_events: { Args: { p_organization_id: string; p_page: number }; Returns: Json }
      gov_dp_submit: { Args: { p_organization_id: string; p_kind: string; p_details: string | null }; Returns: string }
      gov_dp_record: {
        Args: { p_organization_id: string; p_person: string | null; p_requester_name: string; p_contact: string | null; p_kind: string; p_details: string | null; p_channel: string; p_received_on: string }
        Returns: string
      }
      gov_dp_act: { Args: { p_request: string; p_action: string; p_note: string | null }; Returns: undefined }
      gov_dp_withdraw: { Args: { p_request: string }; Returns: undefined }
      gov_my_dp_requests: { Args: { p_organization_id: string }; Returns: Json }
      gov_dp_export: { Args: { p_request: string }; Returns: Json }
      ev_cancel_ticket: { Args: { p_code: string }; Returns: string }
      ev_rate: { Args: { p_code: string; p_rating: number; p_comment: string | null }; Returns: string }
      accept_invitation: {
        Args: { p_token: string }
        Returns: string
      }
      advance_followup: {
        Args: { p_followup_id: string; p_stage_id: string; p_note?: string }
        Returns: string
      }
      assign_followup: {
        Args: { p_followup_id: string; p_profile_id?: string }
        Returns: string
      }
      close_followup: {
        Args: { p_followup_id: string; p_outcome: string; p_note?: string }
        Returns: string
      }
      followup_leaders: {
        Args: { p_organization_id: string; p_branch_id: string }
        Returns: { profile_id: string; display_name: string }[]
      }
      followup_summary: {
        Args: { p_organization_id: string; p_branch_id?: string }
        Returns: { kind: string; key: string; total: number }[]
      }
      log_followup_contact: {
        Args: { p_followup_id: string; p_kind: string; p_note?: string; p_contacted_on?: string }
        Returns: string
      }
      member_counts: {
        Args: { p_organization_id: string; p_branch_id?: string }
        Returns: { status: string; total: number }[]
      }
      my_permissions: {
        Args: { org_id: string }
        Returns: {
          permission_code: string
          scope_type: string
          region_id: string | null
          branch_id: string | null
        }[]
      }
      person_duplicates: {
        Args: {
          p_organization_id: string
          p_first_name?: string
          p_last_name?: string
          p_phone?: string
          p_email?: string
        }
        Returns: {
          person_id: string
          first_name: string
          last_name: string
          other_names: string | null
          phone: string | null
          email: string | null
          person_type: string
          branch_id: string
          is_member: boolean
          matched_on: string
        }[]
      }
      public_branches: {
        Args: { org_slug: string }
        Returns: {
          id: string
          name: string
          is_headquarters: boolean
          address: string | null
          service_times: Json | null
        }[]
      }
      register_member: {
        Args: {
          p_organization_id: string
          p_branch_id: string
          p_first_name?: string
          p_last_name?: string
          p_other_names?: string
          p_gender?: string
          p_date_of_birth?: string
          p_phone?: string
          p_email?: string
          p_address?: string
          p_preferred_locale?: string
          p_status?: string
          p_joined_on?: string
          p_first_visit_on?: string
          p_household_id?: string
          p_person_id?: string
        }
        Returns: string
      }
      register_visitor: {
        Args: {
          p_organization_id: string
          p_branch_id: string
          p_first_name?: string
          p_last_name?: string
          p_other_names?: string
          p_gender?: string
          p_phone?: string
          p_email?: string
          p_address?: string
          p_preferred_locale?: string
          p_first_visit_on?: string
          p_source?: string
          p_assigned_profile_id?: string
          p_person_id?: string
        }
        Returns: string
      }
      resolve_organization: {
        Args: { p_slug: string }
        Returns: {
          id: string
          slug: string
          name: string
          default_locale: string
        }[]
      }
      search_followups: {
        Args: {
          p_organization_id: string
          p_search?: string
          p_branch_id?: string
          p_stage_id?: string
          p_status?: string
          p_mine?: boolean
          p_limit?: number
          p_offset?: number
        }
        Returns: {
          followup_id: string
          person_id: string
          first_name: string
          last_name: string
          other_names: string | null
          phone: string | null
          branch_id: string
          branch_name: string
          status: string
          outcome: string | null
          stage_id: string
          stage_order: number
          assigned_profile_id: string | null
          source: string | null
          first_visit_on: string
          stage_since: string
          due_on: string | null
          is_member: boolean
          total_count: number
        }[]
      }
      restore_member: {
        Args: { p_member_id: string; p_reason?: string; p_effective_on?: string }
        Returns: string
      }
      decide_membership_application: {
        Args: { p_application_id: string; p_approve: boolean; p_note?: string }
        Returns: string
      }
      export_people: {
        Args: {
          p_organization_id: string
          p_columns: string[]
          p_search?: string
          p_branch_id?: string
          p_status?: string
          p_joined_from?: string
          p_joined_to?: string
          p_gender?: string
          p_age_min?: number
          p_age_max?: number
          p_fields?: Json
          p_incomplete?: boolean
          p_complete?: boolean
          p_department?: string
        }
        Returns: Json
      }
      people_sheet: { Args: { p_organization_id: string }; Returns: Json }
      log_export: { Args: { p_organization_id: string; p_what: string; p_detail: Json }; Returns: undefined }
      last_backup: { Args: { p_organization_id: string }; Returns: string | null }
      log_people_extract: { Args: { p_organization_id: string; p_what: string; p_rows: number; p_query: Json }; Returns: string[] }
      create_families: { Args: { p_organization_id: string; p_plan: Json }; Returns: number }
      add_person_file: { Args: { p_person: string; p_name: string; p_data: string }; Returns: string }
      remove_person_file: { Args: { p_file: string }; Returns: string }
      mark_celebration: { Args: { p_person: string; p_kind: string; p_occurs_on: string; p_sent: boolean }; Returns: boolean }
      renew_member_card: { Args: { p_member: string }; Returns: string }
      acknowledge_membership_request: { Args: { p_id: string }; Returns: string }
      refuse_membership_request: { Args: { p_id: string; p_reason: string }; Returns: string }
      member_field_values: {
        Args: { p_organization_id: string; p_keys: string[] }
        Returns: { field: string; answer: string; people: number }[]
      }
      v75_stage: {
        Args: { p_organization_id: string; p_collection: string; p_rows: Json; p_snapshot_date?: string }
        Returns: number
      }
      v75_summary: {
        Args: { p_organization_id: string }
        Returns: { collection: string; kept: number; applied: number; last_import: string }[]
      }
      app_appearance: {
        Args: { p_organization_slug: string }
        Returns: Json
      }
      save_appearance: {
        Args: { p_organization_id: string; p_settings: Json; p_logo?: string; p_logo_mode?: string }
        Returns: undefined
      }
      site_feed: {
        Args: { p_organization_slug: string }
        Returns: Json
      }
      duplicate_candidates: {
        Args: { p_organization_id: string }
        Returns: { kind: string; reason: string; first_id: string; second_id: string }[]
      }
      merge_persons: {
        Args: { p_keep: string; p_drop: string }
        Returns: Json
      }
      merge_households: {
        Args: { p_keep: string; p_drop: string }
        Returns: Json
      }
      dismiss_duplicate: {
        Args: { p_kind: string; p_first: string; p_second: string }
        Returns: undefined
      }
      household_directory: {
        Args: { p_organization_id: string; p_search?: string; p_branch_id?: string; p_limit?: number; p_offset?: number }
        Returns: { household_id: string; name: string; address: string | null; branch_id: string; branch_name: string; people: Json; total_count: number }[]
      }
      member_directory: {
        Args: {
          p_organization_id: string
          p_search?: string
          p_branch_id?: string
          p_status?: string
          p_include_archived?: boolean
          p_joined_from?: string
          p_joined_to?: string
          p_gender?: string
          p_age_min?: number
          p_age_max?: number
          p_field_key?: string
          p_field_value?: string
          p_fields?: Json
          p_incomplete?: boolean
          p_complete?: boolean
          p_department?: string
          p_limit?: number
          p_offset?: number
        }
        Returns: {
          member_id: string
          person_id: string
          member_number: string
          status: string
          branch_id: string
          branch_name: string
          first_name: string
          last_name: string
          other_names: string | null
          gender: string | null
          phone: string | null
          email: string | null
          joined_on: string | null
          archived_at: string | null
          date_of_birth: string | null
          household_id: string | null
          household_name: string | null
          photo_path: string | null
          extra: Json
          missing: string[]
          total_count: number
        }[]
      }
      v75_apply_extra: {
        Args: { p_organization_id: string }
        Returns: number
      }
      my_todo: {
        Args: { p_organization_id: string }
        Returns: Json
      }
      my_workspace: {
        Args: { p_organization_id: string }
        Returns: Json
      }
      bible_member: { Args: { p_church: string; p_telephone: string; p_nom: string; p_prenom: string }; Returns: Json }
      bible_app_link: { Args: { p_organization_id: string }; Returns: string }
      bible_readers_waiting: {
        Args: { p_organization_id: string }
        Returns: { id: string; first_name: string | null; last_name: string | null; other_names: string | null; phone: string | null; church_name: string | null; area: string | null; done: number; last_read_on: string | null; created_at: string; suggestions: Json }[]
      }
      bible_reader_link: { Args: { p_reader: string; p_person: string }; Returns: undefined }
      bible_reader_create: { Args: { p_reader: string; p_branch: string }; Returns: string }
      bible_reader_ignore: { Args: { p_reader: string }; Returns: undefined }
      phone_login: { Args: { p_phone: string; p_password: string }; Returns: Json }
      invitation_phone: { Args: { p_token: string }; Returns: Json }
      set_login_phone: { Args: { p_organization_id: string; p_profile: string; p_phone: string }; Returns: undefined }
      create_password_link: { Args: { p_organization_id: string; p_profile: string; p_token_hash: string }; Returns: undefined }
      admin_logins: { Args: { p_organization_id: string }; Returns: { profile_id: string; phone: string | null; internal_email: boolean; can_help: boolean }[] }
      recycle_preview: { Args: { p_organization_id: string; p_kind: string; p_id: string }; Returns: Json }
      recycle_delete: { Args: { p_organization_id: string; p_kind: string; p_id: string; p_reason?: string }; Returns: string }
      recycle_restore: { Args: { p_bin: string }; Returns: string }
      recycle_purge: { Args: { p_bin: string }; Returns: undefined }
      recycle_list: { Args: { p_organization_id: string }; Returns: { id: string; kind: string; label: string; reason: string | null; attached: number; deleted_by_name: string | null; deleted_at: string; can_purge: boolean }[] }
      admin_accounts: {
        Args: { p_organization_id: string }
        Returns: Json
      }
      public_member_form: { Args: { p_organization_slug: string }; Returns: Json }
      request_password_mail: { Args: { p_organization_slug: string; p_email: string }; Returns: string }
      push_public_key: { Args: Record<PropertyKey, never>; Returns: string | null }
      push_subscribe: { Args: { p_organization_id: string; p: Json }; Returns: string }
      push_unsubscribe: { Args: { p_endpoint: string }; Returns: undefined }
      push_test: { Args: { p_endpoint: string }; Returns: boolean }
      group_people_under_needs: { Args: { p_organization_id: string; p_names: string[]; p_people: string[]; p_branch_id?: string }; Returns: number }
      save_pastoral_note: { Args: { p_id: string | null; p: Json; p_settled?: string[] }; Returns: string }
      request_account: { Args: { p_organization_slug: string; p: Json }; Returns: string }
      account_requests_waiting: { Args: { p_organization_id: string }; Returns: Json }
      mark_account_request: { Args: { p_id: string; p_close: boolean }; Returns: undefined }
      submit_membership_request: { Args: { p_organization_slug: string; p: Json }; Returns: string }
      membership_requests_waiting: { Args: { p_organization_id: string }; Returns: Json }
      decide_membership_request: { Args: { p_id: string; p_accept: boolean; p_person_id?: string }; Returns: string | null }
      interview_times_taken: { Args: { p_organization_slug: string }; Returns: Json }
      book_interview_public: { Args: { p_organization_slug: string; p: Json }; Returns: string }
      book_my_interview: { Args: { p_organization_id: string; p_on: string; p_time?: string; p_counselor?: string; p_topic?: string }; Returns: string }
      my_interview_bookings: {
        Args: { p_organization_id: string }
        Returns: { id: string; booked_on: string; booked_time: string | null; counselor_name: string | null; status: string; arrived_at: string | null; is_today: boolean }[]
      }
      act_my_interview_booking: { Args: { p_id: string; p_action: string }; Returns: undefined }
      interview_queue: { Args: { p_organization_id: string; p_on?: string }; Returns: Json }
      interview_queue_days: { Args: { p_organization_id: string }; Returns: { booked_on: string; total: number }[] }
      book_interview: { Args: { p_organization_id: string; p_branch_id: string; p: Json }; Returns: string }
      act_interview_booking: { Args: { p_id: string; p_action: string; p_on?: string; p_time?: string }; Returns: string }
      interview_counselors: {
        Args: { p_organization_id: string }
        Returns: { name: string }[]
      }
      v75_apply_interviews: {
        Args: { p_organization_id: string }
        Returns: { step: string; created: number; updated: number; skipped: number }[]
      }
      v75_apply: {
        Args: { p_organization_id: string }
        Returns: { step: string; created: number; updated: number; skipped: number }[]
      }
      upcoming_celebrations: {
        Args: { p_organization_id: string; p_days?: number }
        Returns: {
          kind: string
          person_id: string
          member_id: string | null
          first_name: string
          last_name: string
          partner_name: string | null
          phone: string | null
          occurs_on: string
          years: number
          partner_phone: string | null
          sent_on: string | null
        }[]
      }
      people_dashboard: {
        Args: { p_organization_id: string; p_from: string; p_to: string }
        Returns: {
          branch_id: string
          branch_name: string
          members_active: number
          members_candidate: number
          members_inactive: number
          new_members: number
          restorations: number
          transfers_in: number
          visitors: number
          journeys_completed: number
          journeys_open: number
          journeys_overdue: number
          baptisms: number
          applications_pending: number
        }[]
      }
      import_members: {
        Args: { p_organization_id: string; p_branch_id: string; p_rows: Json; p_dry_run?: boolean }
        Returns: { line: number; outcome: string; detail: string | null; member_number: string | null }[]
      }
      correct_attendance: {
        Args: { p_session_id: string; p_person_id: string; p_present: boolean; p_reason: string }
        Returns: string
      }
      self_check_in: {
        Args: { p_code: string }
        Returns: { title: string; held_on: string; already: boolean }[]
      }
      my_attendance: {
        Args: { p_organization_id: string }
        Returns: { held_on: string; title: string; kind: string }[]
      }
      search_attendance_sessions: {
        Args: { p_organization_id: string; p_branch_id?: string; p_limit?: number; p_offset?: number }
        Returns: {
          session_id: string
          title: string
          kind: string
          held_on: string
          status: string
          branch_id: string
          branch_name: string
          present: number
          counted: number | null
          first_time: number | null
          total_count: number
        }[]
      }
      attendance_roster: {
        Args: { p_session_id: string; p_search?: string; p_limit?: number }
        Returns: {
          person_id: string
          first_name: string
          last_name: string
          other_names: string | null
          person_type: string
          present: boolean
          method: string | null
        }[]
      }
      send_encouragement: {
        Args: { p_person_id: string; p_body: string; p_plan_id?: string; p_milestone?: string }
        Returns: string
      }
      run_reading_nudges: { Args: { p_plan_id: string }; Returns: number }
      reading_monitor: {
        Args: { p_plan_id: string; p_branch_id?: string; p_group_id?: string }
        Returns: {
          person_id: string
          first_name: string
          last_name: string
          branch_id: string
          enrolled_on: string
          completed: number
          done_7d: number
          done_30d: number
          last_read_on: string | null
        }[]
      }
      reading_dashboard: { Args: { p_organization_id: string }; Returns: Json }
      fin_dashboard: { Args: { p_organization_id: string; p_from: string; p_to: string }; Returns: Json }
      fin_import: { Args: { p_organization_id: string; p_state: Json }; Returns: Json }
      fin_record_collection: { Args: { p_account: string; p_received_on: string; p_occasion: string; p_witness: string | null; p_handed_by: string | null; p_lines: Json; p_attendance?: number | null; p_remark?: string | null }; Returns: string }
      fin_transfer: { Args: { p_from: string; p_to: string; p_on: string; p_from_currency: string; p_amount: number; p_to_currency: string; p_rate: number | null; p_note: string | null }; Returns: string }
      fin_submit_request: { Args: { p_account: string; p_rubric: string; p_subject: string; p_beneficiary: string | null; p_currency: string; p_amount: number; p_due_on: string | null; p_justification: string; p_activity?: string | null }; Returns: string }
      fin_resubmit_request: { Args: { p_request: string; p_amount: number; p_beneficiary: string | null; p_justification: string }; Returns: string }
      fin_attach_file: { Args: { p_request: string; p_name: string; p_data: string }; Returns: string }
      fin_create_account: { Args: { p_branch: string; p_name: string; p_description: string | null; p_kind: string; p_usd: number | null; p_cdf: number | null }; Returns: string }
      fin_accounts_overview: { Args: { p_organization_id: string; p_from: string; p_to: string }; Returns: { id: string; name: string; description: string | null; kind: string; balance_usd: number; balance_cdf: number; in_usd: number; out_usd: number; in_cdf: number; out_cdf: number }[] }
      fin_remove_rate: { Args: { p_rate: string }; Returns: undefined }
      fin_supplier_schedule: { Args: { p_organization_id: string }; Returns: { id: string; purchase: string; supplier: string; label: string; due_on: string; amount: number; currency: string; rubric: string; set_aside_reason: string | null; request_id: string | null; request_reference: string | null; request_status: string | null; request_amount: number | null }[] }
      fin_supplier_save: { Args: { p_payment: string | null; p_branch: string | null; p_purchase: string; p_supplier: string; p_label: string; p_due_on: string; p_amount: number; p_currency: string; p_rubric: string }; Returns: string }
      fin_supplier_send: { Args: { p_payment: string; p_account: string }; Returns: string }
      fin_supplier_set_aside: { Args: { p_payment: string; p_reason: string | null }; Returns: string }
      act_save: { Args: { p_activity: string | null; p_branch: string | null; p: Json }; Returns: string }
      act_remove: { Args: { p_activity: string }; Returns: undefined }
      act_line_save: { Args: { p_activity: string; p_line: string | null; p_direction: string; p_label: string; p_amount: number }; Returns: string }
      act_line_remove: { Args: { p_line: string }; Returns: undefined }
      act_task_save: { Args: { p_activity: string; p_task: string | null; p_label: string; p_owner: string | null; p_due_on: string | null }; Returns: string }
      act_task_done: { Args: { p_task: string; p_done: boolean }; Returns: undefined }
      act_task_remove: { Args: { p_task: string }; Returns: undefined }
      act_tasks_standard: { Args: { p_activity: string }; Returns: undefined }
      act_results: { Args: { p_activity: string; p: Json | null; p_status: string | null }; Returns: undefined }
      act_validate_year: { Args: { p_organization_id: string; p_year: number }; Returns: number }
      act_close_past: { Args: { p_organization_id: string; p_year: number }; Returns: number }
      act_copy_year: { Args: { p_organization_id: string; p_year: number }; Returns: number }
      act_request_funds: { Args: { p_activity: string; p_account: string; p_currency: string; p_amount: number; p_due_on: string | null; p_subject: string; p_justification: string }; Returns: string }
      act_finance: { Args: { p_organization_id: string }; Returns: { activity_id: string; request_id: string; reference: string; subject: string; amount: number; currency: string; usd: number; status: string; created_at: string }[] }
      act_budget: { Args: { p_organization_id: string; p_year: number }; Returns: { id: string; title: string; starts_on: string; proposed: boolean; expense: number; income: number }[] }
      asset_save: { Args: { p_asset: string | null; p_branch: string | null; p: Json }; Returns: string }
      asset_photo_save: { Args: { p_asset: string; p_data: string | null }; Returns: string }
      asset_remove: { Args: { p_asset: string }; Returns: undefined }
      asset_plan_save: { Args: { p_asset: string; p_plan: string | null; p: Json }; Returns: string }
      asset_plan_remove: { Args: { p_plan: string }; Returns: undefined }
      asset_report_breakdown: { Args: { p_asset: string; p_description: string }; Returns: string }
      asset_intervention_save: { Args: { p_asset: string; p_intervention: string | null; p: Json }; Returns: string }
      asset_intervention_remove: { Args: { p_intervention: string }; Returns: undefined }
      asset_reading_save: { Args: { p_asset: string; p_reading: string | null; p: Json }; Returns: string }
      asset_reading_remove: { Args: { p_reading: string }; Returns: undefined }
      asset_part_save: { Args: { p_part: string | null; p_branch: string | null; p: Json }; Returns: string }
      asset_part_remove: { Args: { p_part: string }; Returns: undefined }
      asset_need_save: { Args: { p_branch: string; p: Json }; Returns: string }
      asset_need_send: { Args: { p_branch: string; p: Json; p_account: string }; Returns: string }
      asset_need_set_aside: { Args: { p_branch: string; p: Json; p_reason: string }; Returns: string }
      asset_needs_state: { Args: { p_organization_id: string }; Returns: { id: string; reference: string; status: string; step_code: number | null }[] }
      fin_account_names: { Args: { p_organization_id: string }; Returns: { id: string; name: string }[] }
      fin_sign_request: { Args: { p_request: string; p_decision: string; p_note: string | null }; Returns: string }
      fin_pay_request: { Args: { p_request: string; p_on: string }; Returns: string }
      fin_generate_due: { Args: { p_organization_id: string }; Returns: number }
      fin_close_month: { Args: { p_organization_id: string; p_month: string }; Returns: string }
      fin_reopen_month: { Args: { p_organization_id: string; p_month: string; p_reason: string }; Returns: string }
      fin_cancel_collection: { Args: { p_collection: string }; Returns: undefined }
      fin_cancel_entry: { Args: { p_entry: string }; Returns: undefined }
      fin_regularise_count: { Args: { p_count: string }; Returns: string }
      fin_explain_entry: { Args: { p_entry: string; p_rubric: string; p_explanation: string; p_beneficiary: string | null }; Returns: undefined }
      fin_grid: { Args: { p_account: string; p_month: string; p_currency: string }; Returns: Json }
      fin_grid_in: { Args: { p_account: string; p_on: string; p_currency: string; p_category: string; p_amount: number }; Returns: undefined }
      fin_grid_out: { Args: { p_account: string; p_on: string; p_currency: string; p_kind: string; p_amount: number; p_rubric: string; p_subject: string; p_beneficiary: string | null; p_justification: string }; Returns: string }
      fin_grid_change: { Args: { p_request: string; p_amount: number }; Returns: undefined }
      fin_item_change: { Args: { p_item: string; p_year: number; p_percent: number }; Returns: undefined }
      fin_project_step: { Args: { p_project: string; p_percent: number; p_comment: string; p_close?: boolean }; Returns: undefined }
      fin_project_correct: { Args: { p_project: string; p_index: number; p_percent: number; p_comment: string; p_reason: string }; Returns: undefined }
      fin_pledge_change: { Args: { p_pledge: string; p_name: string; p_amount: number; p_phone: string | null; p_reason: string | null }; Returns: undefined }
      fin_pledges_unconfirm: { Args: { p_project: string; p_pledges: string[]; p_reason: string | null }; Returns: number }
      fin_pledge_anonymise: { Args: { p_pledge: string }; Returns: string }
      fin_book: { Args: { p_organization_id: string; p_from: string; p_to: string }; Returns: Json }
      fin_report_comment: { Args: { p_organization_id: string; p_from: string; p_to: string; p_key: string; p_body: string | null }; Returns: undefined }
      fin_team_rights: { Args: { p_organization_id: string }; Returns: Json }
      fin_record_count: { Args: { p_account: string; p_on: string; p_currency: string; p_counted: number; p_witness: string; p_note: string | null; p_bills?: Json | null }; Returns: string }
      fin_decide_count: { Args: { p_count: string; p_decision: string }; Returns: string }
      fin_report: { Args: { p_organization_id: string; p_from: string; p_to: string }; Returns: Json }
      fin_budget_report: { Args: { p_organization_id: string; p_year: number }; Returns: Json }
      fin_projects_report: { Args: { p_organization_id: string }; Returns: Json }
      fin_find_givers: {
        Args: { p_organization_id: string; p_query: string }
        Returns: { id: string; first_name: string; last_name: string; other_names: string | null; member_number: string | null; branch_name: string }[]
      }
      ministries_create_defaults: { Args: { p_organization_id: string }; Returns: number }
      ministry_set_member: { Args: { p_ministry: string; p_person: string; p_role: string }; Returns: string }
      ministry_remove_member: { Args: { p_ministry: string; p_person: string; p_reason: string | null }; Returns: undefined }
      ministry_transfer_member: { Args: { p_from: string; p_to: string; p_person: string }; Returns: string }
      ministry_roster: { Args: { p_ministry: string; p_history?: boolean }; Returns: { person_id: string; name: string; role: string; joined_on: string; left_on: string | null; left_reason: string | null; skills: string | null; availability: string | null; is_me: boolean }[] }
      ministries_mine: { Args: { p_organization_id: string }; Returns: { id: string; name: string; kind: string; branch_id: string | null; roles: string[] }[] }
      ministry_member_details: { Args: { p_ministry: string; p_person: string; p_skills: string | null; p_availability: string | null }; Returns: undefined }
      ministry_find_people: { Args: { p_ministry: string; p_query: string }; Returns: { id: string; first_name: string; last_name: string; other_names: string | null; member_number: string | null }[] }
      ministry_update_my_task: { Args: { p_task: string; p_progress: number; p_ask_approval: boolean }; Returns: undefined }
      fin_decide_ministry_budget: { Args: { p_budget: string; p_decision: string; p_note: string | null }; Returns: string }
      ministry_submit_request: { Args: { p_ministry: string; p_rubric: string; p_subject: string; p_beneficiary: string | null; p_currency: string; p_amount: number; p_due_on: string | null; p_justification: string }; Returns: string }
      invitation_state: { Args: { p_token: string; p_email?: string }; Returns: Json }
      bible_names: { Args: { p_church: string; p_texte: string }; Returns: Json }
      bible_confirm: { Args: { p_church: string; p_fiches: string[]; p_telephone: string }; Returns: Json }
      ministry_home: { Args: { p_ministry: string }; Returns: Json }
      ministry_document: { Args: { p_document: string }; Returns: Json }
      couples_open: { Args: { p_ministry: string }; Returns: Json }
      couple_save: { Args: { p_ministry: string; p_no: string; p_data: Json; p_version: number }; Returns: number }
      couple_config_save: { Args: { p_ministry: string; p_config: Json }; Returns: undefined }
      couple_lesson_save: { Args: { p_ministry: string; p_lesson: string; p_data: Json }; Returns: undefined }
      couple_course: { Args: { p_ministry: string; p_no: string }; Returns: Json }
      couple_course_set: { Args: { p_ministry: string; p_no: string; p_side: string; p_open: boolean; p_person?: string }; Returns: undefined }
      ministry_dashboard: { Args: { p_ministry: string; p_year: number }; Returns: Json }
      ministries_overview: { Args: { p_organization_id: string; p_year: number }; Returns: Json }
      social_setup: { Args: { p_organization_id: string; p_ministry: string; p_account: string | null }; Returns: undefined }
      social_save_settings: { Args: { p_organization_id: string; p_threshold_usd: number; p_threshold_cdf: number; p_reserve_floor_usd: number; p_max_urgent: number; p_bereavement: Json; p_split: Json }; Returns: undefined }
      social_import: { Args: { p_organization_id: string; p_state: Json }; Returns: Json }
      social_qualify: { Args: { p_case: string; p_priority: string }; Returns: undefined }
      social_set_status: { Args: { p_case: string; p_status: string; p_note: string | null; p_partner?: string | null }; Returns: undefined }
      social_propose_aid: { Args: { p_case: string; p_kind: string; p_heading: string; p_currency: string | null; p_amount: number | null; p_mode: string | null; p_description: string }; Returns: string }
      social_pastor_decision: { Args: { p_aid: string; p_approve: boolean; p_note: string | null }; Returns: string }
      social_clear_danger: { Args: { p_case: string; p_note: string | null }; Returns: undefined }
      social_fund: { Args: { p_organization_id: string; p_year: number }; Returns: Json }
      social_record_income: { Args: { p_organization_id: string; p_on: string | null; p_currency: string; p_amount: number; p_source: string; p_heading: string | null; p_note: string | null }; Returns: string }
      social_decide_income: { Args: { p_income: string; p_validate: boolean; p_note: string | null }; Returns: string }
      social_pay_aid: { Args: { p_aid: string; p_paid_on: string | null; p_mode: string | null; p_receipt: string | null; p_acknowledged?: boolean | null; p_paid_to?: string | null }; Returns: undefined }
      social_record_disbursement: { Args: { p_organization_id: string; p_recurring: string | null; p_beneficiary: string | null; p_heading: string; p_currency: string; p_amount: number; p_description: string; p_mode: string | null; p_paid_on: string | null; p_receipt: string | null; p_due_on?: string | null; p_acknowledged?: boolean | null; p_paid_to?: string | null }; Returns: string }
      social_complete_payment: { Args: { p_aid: string; p_beneficiary: string | null; p_description: string; p_receipt: string | null; p_paid_to: string | null; p_acknowledged: boolean | null }; Returns: number }
      social_attach_receipt: { Args: { p_aid: string; p_name: string | null; p_data: string }; Returns: string }
      social_decide_aid: { Args: { p_case: string; p_kind: string; p_heading: string; p_currency: string | null; p_amount: number | null; p_mode: string; p_description: string; p_partial: boolean; p_requested: number | null; p_comment: string | null }; Returns: string }
      social_pastor_decide: { Args: { p_aid: string; p_outcome: string; p_amount: number | null; p_note: string | null; p_partner: string | null }; Returns: string }
      social_receive_gift: { Args: { p_organization_id: string; p_on: string | null; p_kind: string; p_donor: string | null; p_item: string | null; p_unit: string | null; p_quantity: number | null; p_expires_on: string | null; p_value: number | null; p_currency: string | null; p_wish: string | null; p_receipt_given: boolean | null; p_received_with: string | null; p_note: string | null }; Returns: string }
      social_distribute: { Args: { p_organization_id: string; p_on: string | null; p_beneficiary: string | null; p_household: string | null; p_items: Json; p_acknowledged: boolean | null }; Returns: string }
      social_acknowledge: { Args: { p_batch: string }; Returns: number }
      social_team: { Args: { p_organization_id: string }; Returns: Json }
      social_commit: { Args: { p_organization_id: string; p_person: string; p_signed: boolean; p_on: string | null }; Returns: undefined }
      direction_note_add: { Args: { p_organization_id: string; p_to: string; p_body: string; p_author: string | null }; Returns: string }
      direction_note_remove: { Args: { p_note: string }; Returns: undefined }
      direction_figures: { Args: { p_organization_id: string; p_year: number }; Returns: Json }
      direction_activity: { Args: { p_organization_id: string }; Returns: { id: string; at: string; area: string; table_name: string; action: string; actor: string | null; detail: Json }[] }
      social_totals: { Args: { p_organization_id: string; p_year: number }; Returns: Json }
      evangelism_postpone: { Args: { p_campaign: string; p_note: string | null }; Returns: undefined }
      evangelism_reschedule: { Args: { p_campaign: string; p_starts_on: string; p_ends_on: string }; Returns: undefined }
      evangelism_step: { Args: { p_response: string; p_step: string; p_done_on: string | null }; Returns: undefined }
      evangelism_submit_request: { Args: { p_campaign: string; p_subject: string; p_beneficiary: string | null; p_currency: string; p_amount: number; p_due_on: string | null; p_justification: string; p_line?: string }; Returns: string }
      evangelism_request_funds: { Args: { p_branch: string; p_line: string; p_subject: string; p_beneficiary: string | null; p_currency: string; p_amount: number; p_due_on: string | null; p_justification: string }; Returns: string }
      evangelism_budget: { Args: { p_organization_id: string; p_year: number }; Returns: Json }
      evangelism_report: { Args: { p_organization_id: string; p_year: number }; Returns: Json }
      evangelism_team_numbers: { Args: { p_organization_id: string; p_year: number }; Returns: { id: string; outings: number; followed: number }[] }
      social_tick_step: { Args: { p_case: string; p_step: number; p_label: string; p_done: boolean }; Returns: undefined }
      social_refuse_payment: { Args: { p_aid: string; p_note: string }; Returns: undefined }
      social_review_register: { Args: { p_entry: string; p_keep: boolean; p_months: number | null; p_criteria: number[]; p_reason: string | null; p_note: string | null }; Returns: string | null }
      social_audit_registers: { Args: { p_organization_id: string; p_month: string }; Returns: undefined }
      social_statement: { Args: { p_organization_id: string; p_month: string }; Returns: Json }
      social_sign_statement: { Args: { p_organization_id: string; p_month: string; p_as: string; p_usd: number | null; p_cdf: number | null }; Returns: undefined }
      social_cosign_aid: { Args: { p_aid: string }; Returns: string | null }
      social_cancel_aid: { Args: { p_aid: string; p_note: string }; Returns: undefined }
      social_dashboard: { Args: { p_organization_id: string; p_year: number }; Returns: Json }
      evangelism_my_campaigns: { Args: Record<string, never>; Returns: string[] }
      evangelism_save_settings: { Args: { p_organization_id: string; p_first_contact_days: number; p_retention_months: number }; Returns: undefined }
      evangelism_submit: { Args: { p_type: string; p_id: string }; Returns: undefined }
      evangelism_decide: { Args: { p_type: string; p_id: string; p_decision: string; p_note: string | null }; Returns: undefined }
      evangelism_assign: { Args: { p_response: string; p_worker: string }; Returns: undefined }
      evangelism_set_followup: { Args: { p_response: string; p_status: string }; Returns: undefined }
      evangelism_withdraw: { Args: { p_response: string }; Returns: undefined }
      evangelism_connect: { Args: { p_response: string; p_branch: string }; Returns: string }
      evangelism_purge: { Args: { p_organization_id: string }; Returns: number }
      evangelism_dashboard: { Args: { p_organization_id: string; p_year: number }; Returns: Json }
      campaign_summary: { Args: { p_campaign: string }; Returns: Json }
      hr_setup: { Args: { p_organization_id: string }; Returns: undefined }
      hr_save_settings: { Args: { p_organization_id: string; p_contract_alert_days: number; p_work_saturday: boolean }; Returns: undefined }
      hr_set_payroll: { Args: { p_organization_id: string; p_enabled: boolean; p_checked_by: string | null; p_checked_on: string | null; p_note: string | null }; Returns: undefined }
      hr_change_post: { Args: { p_employee: string; p_position: string | null; p_branch: string; p_supervisor: string | null; p_from: string; p_reason: string; p_note: string | null }; Returns: undefined }
      hr_decide_appointment: { Args: { p_appointment: string; p_decision: string; p_note: string | null }; Returns: string | null }
      hr_cancel_appointment: { Args: { p_appointment: string }; Returns: undefined }
      hr_record_departure: { Args: { p_employee: string; p_end_date: string; p_reason: string; p_note: string | null }; Returns: undefined }
      hr_renew_contract: { Args: { p_contract: string; p_reference: string; p_ends_on: string | null; p_notes: string | null }; Returns: string }
      hr_leave_available: { Args: { p_employee: string; p_type: string; p_year: number }; Returns: number | null }
      hr_decide_leave: { Args: { p_request: string; p_decision: string; p_note: string | null }; Returns: string }
      hr_cancel_leave: { Args: { p_request: string }; Returns: undefined }
      hr_check_in: { Args: { p_remote: boolean }; Returns: undefined }
      hr_check_out: { Args: Record<string, never>; Returns: undefined }
      hr_open_cycle: { Args: { p_cycle: string }; Returns: number }
      hr_close_cycle: { Args: { p_cycle: string }; Returns: undefined }
      hr_review_self: { Args: { p_review: string; p_text: string }; Returns: undefined }
      hr_review_manager: { Args: { p_review: string; p_assessment: string; p_rating: number; p_strengths: string | null; p_improvements: string | null; p_plan: string | null; p_promotion: boolean }; Returns: undefined }
      hr_review_acknowledge: { Args: { p_review: string; p_comment: string | null }; Returns: undefined }
      hr_prepare_run: { Args: { p_organization_id: string; p_period: string }; Returns: string }
      hr_run_action: { Args: { p_run: string; p_action: string; p_note: string | null }; Returns: string }
      hr_find_people: { Args: { p_organization_id: string; p_query: string }; Returns: { id: string; name: string; branch_id: string; has_login: boolean; profile_id: string | null }[] }
      hr_dashboard: { Args: { p_organization_id: string }; Returns: Json }
      academy_setup: { Args: { p_organization_id: string }; Returns: undefined }
      academy_save_settings: { Args: { p_organization_id: string; p_student_prefix: string; p_certificate_prefix: string; p_pass_mark: number; p_grade_bands: Json | null; p_applications_open: boolean; p_requires_payment: boolean; p_finance_account: string | null }; Returns: undefined }
      academy_finance_accounts: { Args: { p_organization_id: string }; Returns: { id: string; name: string; kind: string }[] }
      academy_find_people: { Args: { p_organization_id: string; p_query: string }; Returns: { id: string; name: string; branch_id: string; has_login: boolean; phone: string | null; email: string | null }[] }
      academy_join: { Args: { p_organization_id: string }; Returns: string }
      academy_invite_student: { Args: { p_student: string; p_email: string; p_token_hash: string }; Returns: undefined }
      academy_invite_instructor: { Args: { p_instructor: string; p_email: string; p_token_hash: string }; Returns: undefined }
      academy_accept_invitation: { Args: { p_token: string }; Returns: string | null }
      academy_set_instructor_status: { Args: { p_instructor: string; p_status: string }; Returns: undefined }
      academy_public_catalogue: { Args: { p_slug: string }; Returns: Json }
      submit_academy_application: { Args: { p_slug: string; p_first_name: string; p_last_name: string; p_phone: string | null; p_email: string | null; p_city: string | null; p_programme: string | null; p_course: string | null; p_motivation: string | null; p_background: string | null; p_trap?: string | null }; Returns: undefined }
      academy_application_matches: { Args: { p_organization_id: string }; Returns: { application_id: string; person_id: string; name: string; branch_id: string; has_login: boolean; same_phone: boolean; sure: boolean }[] }
      academy_student_link: { Args: { p_student: string; p_phone: string | null; p_token_hash: string }; Returns: string }
      academy_decide_application: { Args: { p_application: string; p_decision: string; p_branch: string; p_note: string | null; p_person?: string | null }; Returns: string | null }
      fin_mobile_save: { Args: { p_branch: string; p_provider: string; p_phone: string; p_holder: string; p_active: boolean }; Returns: string }
      my_gift_desk: { Args: { p_organization_id: string }; Returns: Json }
      gift_declare: { Args: { p_organization_id: string; p_provider: string; p_amount: number; p_currency: string; p_category: string; p_reference: string; p_sent_on: string }; Returns: string }
      my_service: { Args: { p_organization_id: string }; Returns: Json }
      service_send: { Args: { p_ministry: string; p_held_on: string; p_occasion: string | null; p_answers: Json; p_note: string | null; p_witness: string | null; p_client_ref: string; p_report?: string | null }; Returns: string }
      service_decide: { Args: { p_report: string; p_decision: string; p_note: string | null }; Returns: string }
      service_week: { Args: { p_organization_id: string; p_from: string }; Returns: Json }
      service_form_get: { Args: { p_ministry: string }; Returns: Json }
      service_form_save: { Args: { p_ministry: string; p_fields: Json | null; p_who: string }; Returns: undefined }
      academy_verify_certificate: { Args: { p_slug: string; p_code: string }; Returns: Json }
      academy_request_enrolment: { Args: { p_class: string }; Returns: string }
      academy_enrol: { Args: { p_student: string; p_class: string; p_programme_enrolment: string | null; p_override: string | null }; Returns: string }
      academy_decide_enrolment: { Args: { p_enrolment: string; p_decision: string; p_note: string | null }; Returns: undefined }
      academy_withdraw: { Args: { p_enrolment: string; p_note: string | null }; Returns: undefined }
      academy_enrol_programme: { Args: { p_student: string; p_programme: string }; Returns: string }
      academy_mark_lesson: { Args: { p_enrolment: string; p_lesson: string; p_done: boolean }; Returns: undefined }
      academy_take: { Args: { p_assessment: string; p_enrolment: string }; Returns: Json }
      academy_submit: { Args: { p_submission: string; p_answers: Json | null; p_text: string | null; p_file_path: string | null }; Returns: string }
      academy_grade: { Args: { p_submission: string; p_score: number; p_feedback: string | null }; Returns: undefined }
      academy_record_practical: { Args: { p_assessment: string; p_enrolment: string; p_score: number; p_feedback: string | null }; Returns: string }
      academy_course_result: { Args: { p_enrolment: string }; Returns: Json }
      academy_complete: { Args: { p_enrolment: string; p_decision: string; p_note: string | null }; Returns: undefined }
      academy_balance: { Args: { p_student: string }; Returns: Json }
      academy_record_payment: { Args: { p_student: string; p_amount: number; p_currency: string; p_received_on: string; p_method: string; p_reference: string | null }; Returns: string }
      academy_issue_certificate: { Args: { p_enrolment: string | null; p_programme_enrolment: string | null }; Returns: string }
      academy_revoke_certificate: { Args: { p_certificate: string; p_reason: string }; Returns: undefined }
      academy_reissue_certificate: { Args: { p_certificate: string; p_reason: string }; Returns: string }
      academy_class_report: { Args: { p_class: string }; Returns: Json }
      academy_dashboard: { Args: { p_organization_id: string }; Returns: Json }
      mission_submit_request: { Args: { p_mission: string; p_subject: string; p_beneficiary: string | null; p_currency: string; p_amount: number; p_due_on: string | null; p_justification: string }; Returns: string }
      mission_summary: { Args: { p_mission: string }; Returns: Json }
      evangelism_workers: { Args: { p_organization_id: string }; Returns: { id: string; name: string }[] }
      evangelism_person_names: { Args: { p_organization_id: string; p_ids: string[] }; Returns: { id: string; name: string }[] }
      prayer_campaign_summary: { Args: { p_campaign: string }; Returns: Json }
      evangelism_set_online_form: { Args: { p_campaign: string; p_open: boolean }; Returns: string | null }
      public_campaign_form: { Args: { p_slug: string; p_code: string }; Returns: Json }
      submit_gospel_response: {
        Args: { p_slug: string; p_code: string; p_name: string | null; p_requests: string[]; p_consent: boolean; p_phone: string | null; p_email: string | null; p_channel: string | null; p_language: string | null; p_age_band: string; p_prayer: string | null; p_referral: string | null; p_trap?: string | null }
        Returns: undefined
      }
      evangelism_people: { Args: { p_organization_id: string; p_query: string }; Returns: { id: string; name: string; has_login: boolean }[] }
      fin_recent_gifts: {
        Args: { p_organization_id: string }
        Returns: { id: string; entry_date: string; category: string; currency: string; amount: number; status: string; receipt_number: string | null; person_id: string; giver: string; payment_method: string | null; payment_provider: string | null; payment_reference: string | null; entered_by: string | null; entered_by_name: string | null }[]
      }
      fin_giving_statement: { Args: { p_person: string; p_year: number }; Returns: Json }
      fin_receipt: { Args: { p_entry: string }; Returns: Json }
      fin_uncleared: {
        Args: { p_account: string; p_currency: string; p_until: string }
        Returns: { id: string; entry_date: string; direction: string; amount: number; category: string; note: string | null; payment_reference: string | null }[]
      }
      fin_book_balance: { Args: { p_account: string; p_currency: string; p_until: string }; Returns: number }
      fin_reconcile: { Args: { p_account: string; p_currency: string; p_statement_date: string; p_statement_balance: number; p_entries: string[]; p_note: string | null }; Returns: string }
      fin_decide_reconciliation: { Args: { p_reconciliation: string; p_decision: string }; Returns: string }
      home_dashboard: { Args: { p_organization_id: string }; Returns: Json }
      formation_overview: {
        Args: { p_programme_id: string }
        Returns: { participants: number; step_id: string | null; step_title: string | null; sort_order: number | null; done: number }[]
      }
      reading_overview: {
        Args: { p_plan_id: string }
        Returns: { enrolled: number; sharing: number; active_7d: number; read_today: number }[]
      }
      reading_progress: {
        Args: { p_plan_id: string }
        Returns: {
          person_id: string
          first_name: string
          last_name: string
          enrolled_on: string
          completed: number
          last_read_on: string | null
        }[]
      }
      apply_service_template: {
        Args: { p_session_id: string; p_template_id: string }
        Returns: number
      }
      my_assignments: {
        Args: { p_organization_id: string }
        Returns: { assignment_id: string; role: string; status: string; title: string; held_on: string; starts_at: string | null; venue: string | null }[]
      }
      check_in_child: {
        Args: { p_session_id: string; p_child_person_id: string; p_dropped_by_name?: string }
        Returns: { checkin_id: string; pickup_code: string }[]
      }
      release_child: {
        Args: { p_checkin_id: string; p_relationship_id: string; p_code?: string; p_override_reason?: string }
        Returns: string
      }
      children_desk: {
        Args: { p_session_id: string }
        Returns: {
          checkin_id: string
          child_person_id: string
          first_name: string
          last_name: string
          status: string
          checked_in_at: string
          released_at: string | null
          released_to_name: string | null
          release_method: string | null
          dropped_by_name: string | null
          contacts: Json
        }[]
      }
      prayer_triage: {
        Args: { p_organization_id: string }
        Returns: { request_id: string; branch_id: string; category: string; preferred_follow_up: string; created_at: string }[]
      }
      assign_prayer_request: {
        Args: { p_request_id: string; p_profile_id: string }
        Returns: undefined
      }
      open_pastoral_case: {
        Args: { p_person_id: string; p_category?: string; p_summary?: string; p_classification?: string; p_prayer_request_id?: string }
        Returns: string
      }
      read_pastoral_case: {
        Args: { p_case_id: string }
        Returns: Json
      }
      add_case_note: {
        Args: { p_case_id: string; p_kind: string; p_body: string }
        Returns: string
      }
      update_pastoral_case: {
        Args: { p_case_id: string; p_status: string; p_next_follow_up_on?: string; p_summary?: string }
        Returns: undefined
      }
      set_case_access: {
        Args: { p_case_id: string; p_profile_id: string; p_grant: boolean }
        Returns: undefined
      }
      reassign_pastoral_case: {
        Args: { p_case_id: string; p_new_lead: string; p_reason: string }
        Returns: undefined
      }
      case_register: {
        Args: { p_organization_id: string }
        Returns: { case_id: string; reference: string; branch_id: string; lead_profile_id: string; status: string; opened_at: string; lead_active: boolean }[]
      }
      care_team: {
        Args: { p_organization_id: string; p_branch_id: string }
        Returns: { profile_id: string; display_name: string; cases: boolean; prayer: boolean; appointments: boolean }[]
      }
      group_roster: {
        Args: { p_group_id: string }
        Returns: { person_id: string; first_name: string; last_name: string; phone: string | null; joined_on: string }[]
      }
      my_mentees: {
        Args: { p_organization_id: string }
        Returns: { enrollment_id: string; person_id: string; first_name: string; last_name: string; pathway_id: string; status: string }[]
      }
      care_dashboard: {
        Args: { p_organization_id: string }
        Returns: Json
      }
      pastor_agenda: {
        Args: { p_organization_id: string; p_owner: string; p_from: string; p_to: string }
        Returns: { entry_id: string; kind: string; title: string | null; starts_at: string; ends_at: string; place: string | null; is_private: boolean; source: string; conflict: boolean }[]
      }
      delegate_book: {
        Args: { p_organization_id: string; p_owner: string; p_kind: string; p_title: string; p_starts_at: string; p_ends_at: string; p_place?: string }
        Returns: string
      }
      my_calendars: {
        Args: { p_organization_id: string }
        Returns: { owner_profile_id: string; display_name: string; mine: boolean; can_book: boolean; detail: string; until_on: string | null }[]
      }
      group_people_under_need: { Args: { p_organization_id: string; p_name: string; p_people?: string[]; p_branch_id?: string }; Returns: string }
      rename_need: { Args: { p_need_id: string; p_name: string }; Returns: string }
      remove_need: { Args: { p_need_id: string }; Returns: undefined }
      church_accounts: { Args: { p_organization_id: string }; Returns: { profile_id: string; display_name: string; phone: string | null; is_staff: boolean }[] }
      entrust_followup: { Args: { p_organization_id: string; p: Json }; Returns: number }
      my_entrusted: { Args: { p_organization_id: string }; Returns: Json }
      write_followup_news: { Args: { p_id: string; p_body: string; p_status?: string }; Returns: undefined }
      withdraw_followup: { Args: { p_id: string }; Returns: undefined }
      share_my_agenda: { Args: { p_organization_id: string; p_profile: string; p_detail: string; p_can_book: boolean; p_until?: string }; Returns: string }
      staff_directory: {
        Args: { p_organization_id: string }
        Returns: { profile_id: string; display_name: string }[]
      }
      invitation_clashes: {
        Args: { p_invitation_id: string }
        Returns: { service_date: string; service_label: string; branch_id: string }[]
      }
      my_household: {
        Args: { p_organization_id: string }
        Returns: {
          household_id: string
          household_name: string
          address: string | null
          person_id: string
          first_name: string
          last_name: string
          household_role: string | null
          is_me: boolean
        }[]
      }
      my_relationships: {
        Args: { p_organization_id: string }
        Returns: {
          relationship_id: string
          kind: string
          recorded_on_me: boolean
          first_name: string | null
          last_name: string | null
          outside_name: string | null
          outside_phone: string | null
          is_emergency_contact: boolean
          is_authorized_guardian: boolean
        }[]
      }
      search_households: {
        Args: { p_organization_id: string; p_search?: string; p_limit?: number; p_offset?: number }
        Returns: {
          household_id: string
          name: string
          address: string | null
          branch_id: string
          branch_name: string
          people: number
          archived_at: string | null
          total_count: number
        }[]
      }
      search_members: {
        Args: {
          p_organization_id: string
          p_search?: string
          p_branch_id?: string
          p_status?: string
          p_include_archived?: boolean
          p_joined_from?: string
          p_joined_to?: string
          p_limit?: number
          p_offset?: number
        }
        Returns: {
          member_id: string
          person_id: string
          member_number: string
          status: string
          branch_id: string
          branch_name: string
          first_name: string
          last_name: string
          other_names: string | null
          gender: string | null
          phone: string | null
          email: string | null
          joined_on: string | null
          archived_at: string | null
          total_count: number
        }[]
      }
      search_persons: {
        Args: { p_organization_id: string; p_search: string; p_limit?: number }
        Returns: {
          person_id: string
          first_name: string
          last_name: string
          other_names: string | null
          phone: string | null
          person_type: string
          branch_id: string
          household_id: string | null
        }[]
      }
      set_content_status: {
        Args: {
          entity_table: string
          entity_id: string
          new_status: Database["public"]["Enums"]["content_status"]
        }
        Returns: Database["public"]["Enums"]["content_status"]
      }
      set_member_status: {
        Args: { p_member_id: string; p_status: string; p_reason?: string; p_effective_on?: string }
        Returns: string
      }
      submit_contact_inquiry: {
        Args: {
          org_slug: string
          kind: string
          name: string
          email?: string
          phone?: string
          message?: string
          locale?: string
          consent?: boolean
        }
        Returns: undefined
      }
      transfer_member: {
        Args: { p_member_id: string; p_branch_id: string; p_reason?: string; p_effective_on?: string }
        Returns: string
      }
    }
    Enums: {
      content_status: "draft" | "in_review" | "approved" | "published" | "archived"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type PublicSchema = Database["public"]

export type Tables<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Row"]
export type TablesInsert<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Insert"]
export type TablesUpdate<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Update"]
export type Enums<T extends keyof PublicSchema["Enums"]> = PublicSchema["Enums"][T]

export const Constants = {
  public: {
    Enums: {
      content_status: ["draft", "in_review", "approved", "published", "archived"],
    },
  },
} as const

// ---------------------------------------------------------------------------
// Hand-written additions (NOT produced by the generator — keep them in a
// separate file when this one is replaced).
// ---------------------------------------------------------------------------

/** Shape of every bilingual jsonb column. French is the source language. */
export type I18nText = { fr?: string; en?: string }

export type ContentStatus = Enums<"content_status">

/** Tables whose status moves only through `set_content_status`. */
export type WorkflowTable = "website_pages" | "sermon_series" | "sermons" | "announcements" | "events"

/** The only tables readable without signing in (published / visible rows only). */
export type PublicContentTable =
  | "organization_public_profiles"
  | "media_assets"
  | "website_pages"
  | "website_navigation"
  | "sermon_series"
  | "sermons"
  | "announcements"
  | "events"
  | "service_schedules"
  | "website_sections"

/** `message` of the error raised by `submit_contact_inquiry` (SQLSTATE 22023, or PT429 → HTTP 429). */
export type ContactInquiryError =
  | "consent_required"
  | "unknown_organization"
  | "invalid_kind"
  | "invalid_name"
  | "invalid_email"
  | "invalid_phone"
  | "contact_required"
  | "invalid_message"
  | "invalid_locale"
  | "too_many_requests"
