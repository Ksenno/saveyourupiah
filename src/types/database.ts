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
    PostgrestVersion: "17.2"
  }
  public: {
    Tables: {
      friendships: {
        Row: {
          addressee_id: string
          created_at: string
          id: string
          requester_id: string
          status: Database["public"]["Enums"]["friendship_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          addressee_id: string
          created_at?: string
          id?: string
          requester_id: string
          status?: Database["public"]["Enums"]["friendship_status"]
          updated_at?: string
        }
        Update: {
          addressee_id?: string
          created_at?: string
          id?: string
          requester_id?: string
          status?: Database["public"]["Enums"]["friendship_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "friendships_addressee_id_fkey"
            columns: ["addressee_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "friendships_requester_id_fkey"
            columns: ["requester_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      goal_contributions: {
        Row: {
          amount: number
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string
          goal_id: string
          id: string
          member_id: string
          proof_image_path: string | null
          proof_retention_until: string | null
          rejection_reason: string | null
          status: Database["public"]["Enums"]["contribution_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          goal_id: string
          id?: string
          member_id: string
          proof_image_path?: string | null
          proof_retention_until?: string | null
          rejection_reason?: string | null
          status: Database["public"]["Enums"]["contribution_status"]
          updated_at?: string
        }
        Update: {
          amount?: number
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          goal_id?: string
          id?: string
          member_id?: string
          proof_image_path?: string | null
          proof_retention_until?: string | null
          rejection_reason?: string | null
          status?: Database["public"]["Enums"]["contribution_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "contribution_member_same_goal"
            columns: ["member_id", "goal_id"]
            isOneToOne: false
            referencedRelation: "goal_members"
            referencedColumns: ["id", "goal_id"]
          },
          {
            foreignKeyName: "goal_contributions_confirmed_by_fkey"
            columns: ["confirmed_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      goal_members: {
        Row: {
          goal_id: string
          id: string
          is_admin: boolean
          joined_at: string
          left_at: string | null
          personal_target: number | null
          role: Database["public"]["Enums"]["goal_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          goal_id: string
          id?: string
          is_admin?: boolean
          joined_at?: string
          left_at?: string | null
          personal_target?: number | null
          role?: Database["public"]["Enums"]["goal_role"]
          user_id: string
        }
        Update: {
          goal_id?: string
          id?: string
          is_admin?: boolean
          joined_at?: string
          left_at?: string | null
          personal_target?: number | null
          role?: Database["public"]["Enums"]["goal_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "goal_members_goal_id_fkey"
            columns: ["goal_id"]
            isOneToOne: false
            referencedRelation: "shared_goals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "goal_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      shared_goals: {
        Row: {
          created_at: string
          created_by: string
          deadline: string | null
          id: string
          invite_code: string
          invite_code_hash: string
          is_active: boolean
          mode: Database["public"]["Enums"]["goal_mode"]
          payment_destination: NonNullable<Json>
          target_amount: number
          title: string
          treasurer_user_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          deadline?: string | null
          id?: string
          invite_code: string
          invite_code_hash: string
          is_active?: boolean
          mode: Database["public"]["Enums"]["goal_mode"]
          payment_destination?: NonNullable<Json>
          target_amount: number
          title: string
          treasurer_user_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          deadline?: string | null
          id?: string
          invite_code?: string
          invite_code_hash?: string
          is_active?: boolean
          mode?: Database["public"]["Enums"]["goal_mode"]
          payment_destination?: NonNullable<Json>
          target_amount?: number
          title?: string
          treasurer_user_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "shared_goals_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shared_goals_treasurer_user_id_fkey"
            columns: ["treasurer_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      split_bills: {
        Row: {
          created_at: string
          discount_amount: number
          grand_total: number
          host_user_id: string
          id: string
          public_payout_info_enabled: boolean
          receipt_image_path: string | null
          service_amount: number
          share_enabled: boolean
          share_token: string
          share_token_hash: string
          split_mode: Database["public"]["Enums"]["split_mode"]
          subtotal_amount: number
          tax_amount: number
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          discount_amount?: number
          grand_total: number
          host_user_id: string
          id?: string
          public_payout_info_enabled?: boolean
          receipt_image_path?: string | null
          service_amount?: number
          share_enabled?: boolean
          share_token: string
          share_token_hash: string
          split_mode?: Database["public"]["Enums"]["split_mode"]
          subtotal_amount: number
          tax_amount?: number
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          discount_amount?: number
          grand_total?: number
          host_user_id?: string
          id?: string
          public_payout_info_enabled?: boolean
          receipt_image_path?: string | null
          service_amount?: number
          share_enabled?: boolean
          share_token?: string
          share_token_hash?: string
          split_mode?: Database["public"]["Enums"]["split_mode"]
          subtotal_amount?: number
          tax_amount?: number
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "split_bills_host_user_id_fkey"
            columns: ["host_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      split_item_assignments: {
        Row: {
          bill_id: string
          created_at: string
          id: string
          item_id: string
          participant_id: string
          share_weight: number
        }
        ComputedFields: never
        Insert: {
          bill_id: string
          created_at?: string
          id?: string
          item_id: string
          participant_id: string
          share_weight?: number
        }
        Update: {
          bill_id?: string
          created_at?: string
          id?: string
          item_id?: string
          participant_id?: string
          share_weight?: number
        }
        Relationships: [
          {
            foreignKeyName: "assignment_item_same_bill"
            columns: ["item_id", "bill_id"]
            isOneToOne: false
            referencedRelation: "split_items"
            referencedColumns: ["id", "bill_id"]
          },
          {
            foreignKeyName: "assignment_participant_same_bill"
            columns: ["participant_id", "bill_id"]
            isOneToOne: false
            referencedRelation: "split_participants"
            referencedColumns: ["id", "bill_id"]
          },
        ]
      }
      split_items: {
        Row: {
          bill_id: string
          created_at: string
          id: string
          item_name: string
          quantity: number
          sort_order: number
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          bill_id: string
          created_at?: string
          id?: string
          item_name: string
          quantity: number
          sort_order?: number
          unit_price: number
        }
        Update: {
          bill_id?: string
          created_at?: string
          id?: string
          item_name?: string
          quantity?: number
          sort_order?: number
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "split_items_bill_id_fkey"
            columns: ["bill_id"]
            isOneToOne: false
            referencedRelation: "split_bills"
            referencedColumns: ["id"]
          },
        ]
      }
      split_participants: {
        Row: {
          bill_id: string
          calculated_total: number
          created_at: string
          display_name_snapshot: string
          guest_name: string | null
          id: string
          is_paid: boolean
          paid_at: string | null
          sort_order: number
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          bill_id: string
          calculated_total: number
          created_at?: string
          display_name_snapshot: string
          guest_name?: string | null
          id?: string
          is_paid?: boolean
          paid_at?: string | null
          sort_order?: number
          user_id?: string | null
        }
        Update: {
          bill_id?: string
          calculated_total?: number
          created_at?: string
          display_name_snapshot?: string
          guest_name?: string | null
          id?: string
          is_paid?: boolean
          paid_at?: string | null
          sort_order?: number
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "split_participants_bill_id_fkey"
            columns: ["bill_id"]
            isOneToOne: false
            referencedRelation: "split_bills"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "split_participants_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      users: {
        Row: {
          avatar_url: string | null
          created_at: string
          deleted_at: string | null
          display_name: string
          id: string
          payment_info: NonNullable<Json>
          scan_day_bucket: string | null
          scan_day_count: number
          scan_hour_bucket: string | null
          scan_hour_count: number
          updated_at: string
          username: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          deleted_at?: string | null
          display_name: string
          id: string
          payment_info?: NonNullable<Json>
          scan_day_bucket?: string | null
          scan_day_count?: number
          scan_hour_bucket?: string | null
          scan_hour_count?: number
          updated_at?: string
          username: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          deleted_at?: string | null
          display_name?: string
          id?: string
          payment_info?: NonNullable<Json>
          scan_day_bucket?: string | null
          scan_day_count?: number
          scan_hour_bucket?: string | null
          scan_hour_count?: number
          updated_at?: string
          username?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      consume_scan_quota: { Args: Record<PropertyKey, never>; Returns: Json }
      get_bill_share_link: { Args: { p_bill_id: string }; Returns: Json }
      is_username_available: { Args: { p_username: string }; Returns: Json }
      list_my_friends: { Args: Record<PropertyKey, never>; Returns: Json }
      list_my_split_bills: { Args: { p_limit?: number }; Returns: Json }
      persist_split_bill: {
        Args: {
          p_amounts: Json
          p_items: Json
          p_participants: Json
          p_public_payout_info_enabled?: boolean
          p_receipt_image_path?: string
          p_share_token: string
          p_split_mode: Database["public"]["Enums"]["split_mode"]
          p_title: string
        }
        Returns: Json
      }
      remove_friendship: { Args: { p_friendship_id: string }; Returns: Json }
      request_friendship: { Args: { p_addressee_id: string }; Returns: Json }
      respond_friendship: {
        Args: { p_accept: boolean; p_friendship_id: string }
        Returns: Json
      }
      rotate_bill_share_token: { Args: { p_bill_id: string }; Returns: Json }
      search_users: {
        Args: { p_limit?: number; p_query: string }
        Returns: {
          avatar_url: string
          display_name: string
          id: string
          username: string
        }[]
      }
      set_bill_share_enabled: {
        Args: { p_bill_id: string; p_enabled: boolean }
        Returns: Json
      }
      set_split_participant_paid: {
        Args: { p_is_paid: boolean; p_participant_id: string }
        Returns: Json
      }
      update_my_profile: {
        Args: {
          p_avatar_url?: string
          p_display_name?: string
          p_payment_info?: Json
          p_username?: string
        }
        Returns: Json
      }
    }
    Enums: {
      contribution_status: "pending" | "confirmed" | "rejected"
      friendship_status: "pending" | "accepted"
      goal_mode: "treasurer" | "self_managed"
      goal_role: "admin" | "treasurer" | "member"
      split_mode: "proportional" | "equal"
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
      contribution_status: ["pending", "confirmed", "rejected"],
      friendship_status: ["pending", "accepted"],
      goal_mode: ["treasurer", "self_managed"],
      goal_role: ["admin", "treasurer", "member"],
      split_mode: ["proportional", "equal"],
    },
  },
} as const
