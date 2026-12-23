export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      adv_caution_tracking: {
        Row: {
          caution_key: string
          commentaire: string
          date_demande: string | null
          date_echeance: string | null
          date_obtention: string | null
          echeance_manuelle: boolean
          id: string
          project_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          caution_key: string
          commentaire?: string
          date_demande?: string | null
          date_echeance?: string | null
          date_obtention?: string | null
          echeance_manuelle?: boolean
          id?: string
          project_id: string
          updated_at?: string
        }
        Update: {
          caution_key?: string
          commentaire?: string
          date_demande?: string | null
          date_echeance?: string | null
          date_obtention?: string | null
          echeance_manuelle?: boolean
          id?: string
          project_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "adv_caution_tracking_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      adv_cautions_custom: {
        Row: {
          created_at: string
          id: string
          nom: string
          project_id: string
          statut: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          nom?: string
          project_id: string
          statut?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          nom?: string
          project_id?: string
          statut?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "adv_cautions_custom_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      adv_historique: {
        Row: {
          date: string
          description: string
          id: string
          project_id: string
          user_email: string
        }
        ComputedFields: never
        Insert: {
          date?: string
          description: string
          id?: string
          project_id: string
          user_email?: string
        }
        Update: {
          date?: string
          description?: string
          id?: string
          project_id?: string
          user_email?: string
        }
        Relationships: [
          {
            foreignKeyName: "adv_historique_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      adv_relances: {
        Row: {
          created_at: string
          demarche: string
          echeance: string
          id: string
          project_id: string
          source_id: string | null
          statut: string
          type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          demarche: string
          echeance: string
          id?: string
          project_id: string
          source_id?: string | null
          statut?: string
          type: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          demarche?: string
          echeance?: string
          id?: string
          project_id?: string
          source_id?: string | null
          statut?: string
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "adv_relances_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      adv_status: {
        Row: {
          caution_rg: string
          commentaire: string
          compte_client: string
          contrat_client: string
          contrat_st: string
          created_at: string
          dast: string
          garantie_paiement_st: string
          garantie_sfac: string
          id: string
          project_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          caution_rg?: string
          commentaire?: string
          compte_client?: string
          contrat_client?: string
          contrat_st?: string
          created_at?: string
          dast?: string
          garantie_paiement_st?: string
          garantie_sfac?: string
          id?: string
          project_id: string
          updated_at?: string
        }
        Update: {
          caution_rg?: string
          commentaire?: string
          compte_client?: string
          contrat_client?: string
          contrat_st?: string
          created_at?: string
          dast?: string
          garantie_paiement_st?: string
          garantie_sfac?: string
          id?: string
          project_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "adv_status_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: true
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      beam_elements: {
        Row: {
          created_at: string | null
          factory: string | null
          id: string
          length: number | null
          product_type: string | null
          project_id: string
          repere: string
          section: string | null
          weight: number | null
          zone: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          factory?: string | null
          id?: string
          length?: number | null
          product_type?: string | null
          project_id: string
          repere?: string
          section?: string | null
          weight?: number | null
          zone?: string | null
        }
        Update: {
          created_at?: string | null
          factory?: string | null
          id?: string
          length?: number | null
          product_type?: string | null
          project_id?: string
          repere?: string
          section?: string | null
          weight?: number | null
          zone?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "beam_elements_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      forecast_history: {
        Row: {
          created_at: string
          id: string
          is_initial: boolean
          project_id: string
          snapshot_date: string
          user_email: string
          weeks: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_initial?: boolean
          project_id: string
          snapshot_date?: string
          user_email?: string
          weeks?: NonNullable<Json>
        }
        Update: {
          created_at?: string
          id?: string
          is_initial?: boolean
          project_id?: string
          snapshot_date?: string
          user_email?: string
          weeks?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "forecast_history_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      forecast_slots: {
        Row: {
          created_at: string
          date_end: string
          date_start: string
          forecasted_trucks: NonNullable<Json>
          id: string
          project_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          date_end: string
          date_start: string
          forecasted_trucks?: NonNullable<Json>
          id?: string
          project_id: string
        }
        Update: {
          created_at?: string
          date_end?: string
          date_start?: string
          forecasted_trucks?: NonNullable<Json>
          id?: string
          project_id?: string
        }
        Relationships: []
      }
      forecast_weeks: {
        Row: {
          created_at: string
          id: string
          project_id: string
          team_index: number
          week_number: number
          year: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          project_id: string
          team_index?: number
          week_number: number
          year: number
        }
        Update: {
          created_at?: string
          id?: string
          project_id?: string
          team_index?: number
          week_number?: number
          year?: number
        }
        Relationships: []
      }
      planning_history: {
        Row: {
          action: string
          batch_id: string | null
          created_at: string
          id: string
          new_value: Json | null
          old_value: Json | null
          project_id: string
          truck_id: string | null
          truck_number: string
          user_email: string
        }
        ComputedFields: never
        Insert: {
          action: string
          batch_id?: string | null
          created_at?: string
          id?: string
          new_value?: Json | null
          old_value?: Json | null
          project_id: string
          truck_id?: string | null
          truck_number?: string
          user_email?: string
        }
        Update: {
          action?: string
          batch_id?: string | null
          created_at?: string
          id?: string
          new_value?: Json | null
          old_value?: Json | null
          project_id?: string
          truck_id?: string | null
          truck_number?: string
          user_email?: string
        }
        Relationships: [
          {
            foreignKeyName: "planning_history_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      plans: {
        Row: {
          created_at: string | null
          detected_reperes: Json | null
          id: string
          name: string
          pdf_data_url: string | null
          product_types: Json | null
          project_id: string
          zones: Json | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          detected_reperes?: Json | null
          id?: string
          name?: string
          pdf_data_url?: string | null
          product_types?: Json | null
          project_id: string
          zones?: Json | null
        }
        Update: {
          created_at?: string | null
          detected_reperes?: Json | null
          id?: string
          name?: string
          pdf_data_url?: string | null
          product_types?: Json | null
          project_id?: string
          zones?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "plans_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_access_links: {
        Row: {
          created_at: string | null
          id: string
          label: string | null
          project_id: string
          role: Database["public"]["Enums"]["access_role"]
          token: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string
          label?: string | null
          project_id: string
          role?: Database["public"]["Enums"]["access_role"]
          token?: string
        }
        Update: {
          created_at?: string | null
          id?: string
          label?: string | null
          project_id?: string
          role?: Database["public"]["Enums"]["access_role"]
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_access_links_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: true
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_factory_distances: {
        Row: {
          computed_at: string
          distance_km: number
          duration_min: number
          factory_code: string
          project_id: string
        }
        ComputedFields: never
        Insert: {
          computed_at?: string
          distance_km: number
          duration_min: number
          factory_code: string
          project_id: string
        }
        Update: {
          computed_at?: string
          distance_km?: number
          duration_min?: number
          factory_code?: string
          project_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_factory_distances_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      projects: {
        Row: {
          archived: boolean
          business_manager: string | null
          client_name: string | null
          conductor: string | null
          contact_name: string | null
          contact_phone: string | null
          created_at: string | null
          database_comment: string | null
          database_complete: boolean
          design_manager: string | null
          forecast_period_end: string | null
          forecast_period_start: string | null
          forecast_team_count: number
          forecasted_transports: NonNullable<Json>
          geocode_source: string | null
          geocoded_at: string | null
          id: string
          latitude: number | null
          longitude: number | null
          otp_number: string | null
          show_saturdays: boolean | null
          show_sundays: boolean
          site_address: string | null
          site_name: string | null
          subcontractor: string | null
          supply_only: boolean
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          archived?: boolean
          business_manager?: string | null
          client_name?: string | null
          conductor?: string | null
          contact_name?: string | null
          contact_phone?: string | null
          created_at?: string | null
          database_comment?: string | null
          database_complete?: boolean
          design_manager?: string | null
          forecast_period_end?: string | null
          forecast_period_start?: string | null
          forecast_team_count?: number
          forecasted_transports?: NonNullable<Json>
          geocode_source?: string | null
          geocoded_at?: string | null
          id?: string
          latitude?: number | null
          longitude?: number | null
          otp_number?: string | null
          show_saturdays?: boolean | null
          show_sundays?: boolean
          site_address?: string | null
          site_name?: string | null
          subcontractor?: string | null
          supply_only?: boolean
          updated_at?: string | null
        }
        Update: {
          archived?: boolean
          business_manager?: string | null
          client_name?: string | null
          conductor?: string | null
          contact_name?: string | null
          contact_phone?: string | null
          created_at?: string | null
          database_comment?: string | null
          database_complete?: boolean
          design_manager?: string | null
          forecast_period_end?: string | null
          forecast_period_start?: string | null
          forecast_team_count?: number
          forecasted_transports?: NonNullable<Json>
          geocode_source?: string | null
          geocoded_at?: string | null
          id?: string
          latitude?: number | null
          longitude?: number | null
          otp_number?: string | null
          show_saturdays?: boolean | null
          show_sundays?: boolean
          site_address?: string | null
          site_name?: string | null
          subcontractor?: string | null
          supply_only?: boolean
          updated_at?: string | null
        }
        Relationships: []
      }
      teams: {
        Row: {
          created_at: string | null
          id: string
          name: string
          project_id: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string
          name?: string
          project_id: string
          sort_order?: number
        }
        Update: {
          created_at?: string | null
          id?: string
          name?: string
          project_id?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "teams_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      truck_elements: {
        Row: {
          created_at: string
          element_id: string
          project_id: string
          truck_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          element_id: string
          project_id: string
          truck_id: string
        }
        Update: {
          created_at?: string
          element_id?: string
          project_id?: string
          truck_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "truck_elements_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "truck_elements_truck_id_fkey"
            columns: ["truck_id"]
            isOneToOne: false
            referencedRelation: "trucks"
            referencedColumns: ["id"]
          },
        ]
      }
      trucks: {
        Row: {
          comment: string | null
          created_at: string | null
          date: string
          element_ids: Json | null
          forced_category: string | null
          forced_category_reason: string | null
          handling_means: Json | null
          id: string
          number: string
          project_id: string
          team_id: string | null
          time: string
          transporter: string | null
        }
        ComputedFields: never
        Insert: {
          comment?: string | null
          created_at?: string | null
          date?: string
          element_ids?: Json | null
          forced_category?: string | null
          forced_category_reason?: string | null
          handling_means?: Json | null
          id?: string
          number?: string
          project_id: string
          team_id?: string | null
          time?: string
          transporter?: string | null
        }
        Update: {
          comment?: string | null
          created_at?: string | null
          date?: string
          element_ids?: Json | null
          forced_category?: string | null
          forced_category_reason?: string | null
          handling_means?: Json | null
          id?: string
          number?: string
          project_id?: string
          team_id?: string | null
          time?: string
          transporter?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "trucks_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trucks_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      user_activity: {
        Row: {
          last_seen_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          last_seen_at?: string
          user_id: string
        }
        Update: {
          last_seen_at?: string
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      bulk_update_trucks: {
        Args: { p_changes: Json; p_project_id: string; p_summary: Json }
        Returns: number
      }
      create_project: { Args: Record<PropertyKey, never>; Returns: Json }
      delete_all_trucks: { Args: { p_project_id: string }; Returns: number }
      delete_project: { Args: { p_token: string }; Returns: boolean }
      delete_project_by_id: { Args: { p_project_id: string }; Returns: boolean }
      import_planning_history: {
        Args: { p_done: boolean; p_project_id: string; p_rows: Json }
        Returns: undefined
      }
      import_trucks: { Args: { p_rows: Json }; Returns: undefined }
      is_backup_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      list_user_accounts: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          email: string
          last_seen_at: string
          last_sign_in_at: string
          user_id: string
        }[]
      }
      move_truck_element: {
        Args: { p_element_id: string; p_from: string; p_to: string }
        Returns: undefined
      }
      planning_history_reperes: { Args: { p_ids: string[] }; Returns: Json }
      planning_history_users: {
        Args: { p_project_id: string }
        Returns: {
          user_email: string
        }[]
      }
      project_progress_summary: {
        Args: Record<PropertyKey, never>
        Returns: {
          delivered_weight: number
          first_truck_date: string
          loaded_weight: number
          project_id: string
          total_weight: number
        }[]
      }
      touch_last_seen: { Args: Record<PropertyKey, never>; Returns: boolean }
      validate_token: { Args: { p_token: string }; Returns: Json }
    }
    Enums: {
      access_role: "admin" | "editor" | "viewer"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      access_role: ["admin", "editor", "viewer"],
    },
  },
} as const
