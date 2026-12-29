
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "payments": {
                  Row: {
                    "ai_model": string | null,"ai_result": Json | null,"amount_centavos": number | null,"arrived_at": string | null,"arrived_by": string | null,"captured_at": string,"created_by": string,"duplicate_of": string | null,"id": string,"image_path": string | null,"paid_at": string | null,"provider": Database["public"]['Enums']["provider"] | null,"provider_name": string | null,"reference_key": string | null,"reference_number": string | null,"removed_at": string | null,"removed_by": string | null,"status": Database["public"]['Enums']["pay_status"],"store_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "ai_model"?: string | null,"ai_result"?: Json | null,"amount_centavos"?: number | null,"arrived_at"?: string | null,"arrived_by"?: string | null,"captured_at"?: string,"created_by": string,"duplicate_of"?: string | null,"id": string,"image_path"?: string | null,"paid_at"?: string | null,"provider"?: Database["public"]['Enums']["provider"] | null,"provider_name"?: string | null,"reference_key"?: never,"reference_number"?: string | null,"removed_at"?: string | null,"removed_by"?: string | null,"status"?: Database["public"]['Enums']["pay_status"],"store_id": string
                  }
                  Update: {
                    "ai_model"?: string | null,"ai_result"?: Json | null,"amount_centavos"?: number | null,"arrived_at"?: string | null,"arrived_by"?: string | null,"captured_at"?: string,"created_by"?: string,"duplicate_of"?: string | null,"id"?: string,"image_path"?: string | null,"paid_at"?: string | null,"provider"?: Database["public"]['Enums']["provider"] | null,"provider_name"?: string | null,"reference_key"?: never,"reference_number"?: string | null,"removed_at"?: string | null,"removed_by"?: string | null,"status"?: Database["public"]['Enums']["pay_status"],"store_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "payments_store_id_arrived_by_fkey"
      columns: ["store_id","arrived_by"]
isOneToOne: false
      referencedRelation: "store_members"
      referencedColumns: ["store_id","user_id"]
    },{
      foreignKeyName: "payments_store_id_created_by_fkey"
      columns: ["store_id","created_by"]
isOneToOne: false
      referencedRelation: "store_members"
      referencedColumns: ["store_id","user_id"]
    },{
      foreignKeyName: "payments_store_id_duplicate_of_fkey"
      columns: ["store_id","duplicate_of"]
isOneToOne: false
      referencedRelation: "payments"
      referencedColumns: ["store_id","id"]
    },{
      foreignKeyName: "payments_store_id_removed_by_fkey"
      columns: ["store_id","removed_by"]
isOneToOne: false
      referencedRelation: "store_members"
      referencedColumns: ["store_id","user_id"]
    }
                  ]
                },"store_members": {
                  Row: {
                    "active": boolean,"display_name": string,"role": Database["public"]['Enums']["member_role"],"store_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"display_name": string,"role": Database["public"]['Enums']["member_role"],"store_id": string,"user_id": string
                  }
                  Update: {
                    "active"?: boolean,"display_name"?: string,"role"?: Database["public"]['Enums']["member_role"],"store_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "store_members_store_id_fkey"
      columns: ["store_id"]
isOneToOne: false
      referencedRelation: "stores"
      referencedColumns: ["id"]
    }
                  ]
                },"stores": {
                  Row: {
                    "ai_day": string | null,"ai_reads": number,"created_at": string,"demo": boolean,"id": string,"name": string,"timezone": string
                  }
                  ComputedFields: never
                  Insert: {
                    "ai_day"?: string | null,"ai_reads"?: number,"created_at"?: string,"demo"?: boolean,"id"?: string,"name": string,"timezone"?: string
                  }
                  Update: {
                    "ai_day"?: string | null,"ai_reads"?: number,"created_at"?: string,"demo"?: boolean,"id"?: string,"name"?: string,"timezone"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "ai_limit_reached":
{ Args: { "app_limit": number,"for_store": string }; Returns: boolean
                           },
"am_i_turned_off":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"clear_old_demos":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"confirm_payment":
{ Args: { "new_amount": number,"new_provider": Database["public"]['Enums']["provider"],"new_provider_name": string,"new_reference": string,"payment_id": string }; Returns: Database["public"]['Enums']["pay_status"]
                           },
"create_store":
{ Args: { "owner_name": string,"store_name": string }; Returns: string
                           },
"discard_draft":
{ Args: { "payment_id": string }; Returns: Database["public"]['Enums']["pay_status"]
                           },
"first_use":
{ Args: { "payment_id": string }; Returns: {
              "used_at": string,"used_by": string
            }[]
                           },
"forget_deleted_photos":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"list_cashiers":
{ Args: Record<PropertyKey, never>; Returns: {
              "display_name": string,"email": string,"joined": boolean,"user_id": string
            }[]
                           },
"old_photos":
{ Args: { "at_most": number }; Returns: string[]
                           },
"remove_payment":
{ Args: { "payment_id": string }; Returns: Database["public"]['Enums']["pay_status"]
                           },
"save_extraction":
{ Args: { "model": string,"new_reading": Json,"payment_id": string }; Returns: Json
                           },
"scan_demo_receipt":
{ Args: { "member_id": string,"new_reading": Json,"payment_id": string,"photo_path": string }; Returns: undefined
                           },
"set_arrived":
{ Args: { "arrived": boolean,"payment_id": string }; Returns: undefined
                           },
"start_demo":
{ Args: { "hourly_limit": number,"people": Json,"receipts": Json,"store_name": string }; Returns: string
                           },
"start_receipt":
{ Args: { "app_limit"?: number,"member_id": string,"payment_id": string,"photo_path": string }; Returns: {
              "is_draft": boolean,"may_read": boolean,"reading": Json
            }[]
                           }
          }
          Enums: {
            "member_role": "owner"|"cashier","pay_status": "draft"|"saved"|"duplicate"|"removed","provider": "gcash"|"maya"|"bank"|"other"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            "member_role": ["owner", "cashier"],"pay_status": ["draft", "saved", "duplicate", "removed"],"provider": ["gcash", "maya", "bank", "other"]
          }
        }
} as const
