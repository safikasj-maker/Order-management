// Generated from Supabase (project ntnietiwdpyyqjjfyasi) after migration schema_v1. Regenerate after schema changes.
export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      business_settings: {
        Row: {
          address: string
          footer_note: string
          id: boolean
          logo_path: string | null
          name: string
          phone: string
          updated_at: string
          updated_by: string | null
        }
        Insert: never
        Update: {
          address?: string
          footer_note?: string
          logo_path?: string | null
          name?: string
          phone?: string
        }
        Relationships: []
      }
      customers: {
        Row: {
          address: string | null
          created_at: string
          id: string
          merged_into: string | null
          name: string
          notes: string | null
          phone: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          created_at?: string
          id?: string
          merged_into?: string | null
          name: string
          notes?: string | null
          phone: string
          updated_at?: string
        }
        Update: {
          address?: string | null
          created_at?: string
          id?: string
          merged_into?: string | null
          name?: string
          notes?: string | null
          phone?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "customers_merged_into_fkey"
            columns: ["merged_into"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      order_events: {
        Row: {
          actor_id: string | null
          created_at: string
          details: Json | null
          event_type: string
          from_status: Database["public"]["Enums"]["order_status"] | null
          id: string
          order_id: string
          reason: string | null
          to_status: Database["public"]["Enums"]["order_status"] | null
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          created_at?: string
          details?: Json | null
          event_type: string
          from_status?: Database["public"]["Enums"]["order_status"] | null
          id?: string
          order_id: string
          reason?: string | null
          to_status?: Database["public"]["Enums"]["order_status"] | null
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          details?: Json | null
          event_type?: string
          from_status?: Database["public"]["Enums"]["order_status"] | null
          id?: string
          order_id?: string
          reason?: string | null
          to_status?: Database["public"]["Enums"]["order_status"] | null
        }
        Relationships: [
          {
            foreignKeyName: "order_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_messages: {
        Row: {
          body: string | null
          channel: string
          created_at: string
          id: string
          order_id: string
          sent_by: string | null
          status: "sent" | "skipped"
          trigger: "confirmed" | "edited" | "ready" | "out_for_delivery" | "cancelled"
        }
        Insert: never
        Update: never
        Relationships: []
      }
      backup_log: {
        Row: { created_at: string; created_by: string; id: string }
        Insert: { created_at?: string; created_by?: string; id?: string }
        Update: never
        Relationships: []
      }
      client_errors: {
        Row: { created_at: string; id: string; message: string; path: string | null; stack: string | null; user_agent: string | null; user_id: string | null }
        Insert: never
        Update: never
        Relationships: []
      }
      order_items: {
        Row: {
          created_at: string
          id: string
          line_total: number | null
          order_id: string
          product_id: string
          product_name: string
          quantity: number
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          line_total?: never
          order_id: string
          product_id: string
          product_name: string
          quantity: number
          unit_price: number
        }
        Update: {
          created_at?: string
          id?: string
          line_total?: never
          order_id?: string
          product_id?: string
          product_name?: string
          quantity?: number
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      order_stops: {
        Row: {
          address: string
          contact_name: string | null
          contact_phone: string | null
          created_at: string
          delivered_at: string | null
          driver_id: string | null
          failure_reason: string | null
          id: string
          notes: string | null
          order_id: string
          seq: number
          slot_end: string | null
          slot_start: string | null
          status: Database["public"]["Enums"]["stop_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address: string
          contact_name?: string | null
          contact_phone?: string | null
          created_at?: string
          delivered_at?: string | null
          driver_id?: string | null
          failure_reason?: string | null
          id?: string
          notes?: string | null
          order_id: string
          seq?: number
          slot_end?: string | null
          slot_start?: string | null
          status?: Database["public"]["Enums"]["stop_status"]
          updated_at?: string
        }
        Update: {
          address?: string
          contact_name?: string | null
          contact_phone?: string | null
          created_at?: string
          delivered_at?: string | null
          driver_id?: string | null
          failure_reason?: string | null
          id?: string
          notes?: string | null
          order_id?: string
          seq?: number
          slot_end?: string | null
          slot_start?: string | null
          status?: Database["public"]["Enums"]["stop_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_stops_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_stops_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          created_at: string
          created_by: string | null
          customer_id: string
          delivery_fee: number
          discount: number
          due_at: string | null
          id: string
          notes: string | null
          order_no: number
          order_type: Database["public"]["Enums"]["order_type"]
          payment_method: string | null
          payment_status: Database["public"]["Enums"]["payment_status"]
          refund_needed: boolean
          status: Database["public"]["Enums"]["order_status"]
          total: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          customer_id: string
          delivery_fee?: number
          discount?: number
          due_at?: string | null
          id?: string
          notes?: string | null
          order_no?: never
          order_type: Database["public"]["Enums"]["order_type"]
          payment_method?: string | null
          payment_status?: Database["public"]["Enums"]["payment_status"]
          refund_needed?: boolean
          status?: Database["public"]["Enums"]["order_status"]
          total?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          customer_id?: string
          delivery_fee?: number
          discount?: number
          due_at?: string | null
          id?: string
          notes?: string | null
          order_no?: never
          order_type?: Database["public"]["Enums"]["order_type"]
          payment_method?: string | null
          payment_status?: Database["public"]["Enums"]["payment_status"]
          refund_needed?: boolean
          status?: Database["public"]["Enums"]["order_status"]
          total?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "orders_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      payments: {
        Row: {
          amount: number
          id: string
          method: string | null
          note: string | null
          order_id: string
          received_at: string
          received_by: string | null
          stop_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          id?: string
          method?: string | null
          note?: string | null
          order_id: string
          received_at?: string
          received_by?: string | null
          stop_id?: string | null
        }
        Update: {
          amount?: number
          id?: string
          method?: string | null
          note?: string | null
          order_id?: string
          received_at?: string
          received_by?: string | null
          stop_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payments_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_received_by_fkey"
            columns: ["received_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_stop_id_fkey"
            columns: ["stop_id"]
            isOneToOne: false
            referencedRelation: "order_stops"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          active: boolean
          created_at: string
          id: string
          name: string
          price: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          name: string
          price: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          name?: string
          price?: number
          updated_at?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          active: boolean
          created_at: string
          email: string | null
          id: string
          name: string
          role: Database["public"]["Enums"]["user_role"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          email?: string | null
          id: string
          name?: string
          role?: Database["public"]["Enums"]["user_role"]
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          email?: string | null
          id?: string
          name?: string
          role?: Database["public"]["Enums"]["user_role"]
          updated_at?: string
        }
        Relationships: []
      }
      stop_items: {
        Row: {
          id: string
          order_item_id: string
          quantity: number
          stop_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          order_item_id: string
          quantity: number
          stop_id: string
        }
        Update: {
          id?: string
          order_item_id?: string
          quantity?: number
          stop_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stop_items_order_item_id_fkey"
            columns: ["order_item_id"]
            isOneToOne: false
            referencedRelation: "order_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stop_items_stop_id_fkey"
            columns: ["stop_id"]
            isOneToOne: false
            referencedRelation: "order_stops"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      export_all: { Args: never; Returns: Json }
      log_client_error: {
        Args: { p_message: string; p_stack?: string; p_path?: string; p_user_agent?: string }
        Returns: undefined
      }
      log_order_message: {
        Args: { p_order_id: string; p_trigger: string; p_status: string; p_body?: string }
        Returns: string
      }
      report_sales: {
        Args: { p_from: string; p_to: string; p_bucket?: string }
        Returns: { period: string; orders: number; sales: number; collected: number; outstanding: number }[]
      }
      report_best_sellers: {
        Args: { p_from: string; p_to: string }
        Returns: { product_id: string; product_name: string; quantity: number; item_value: number }[]
      }
      report_customers: {
        Args: { p_from: string; p_to: string }
        Returns: { customer_id: string; name: string; phone: string; orders: number; spend: number; all_time_orders: number; is_repeat: boolean; last_order: string }[]
      }
      report_unpaid: {
        Args: { p_from?: string; p_to?: string }
        Returns: { order_id: string; order_no: number; customer_name: string; customer_phone: string; order_date: string; status: Database["public"]["Enums"]["order_status"]; total: number; paid: number; balance: number; age_days: number }[]
      }
      report_dashboard: {
        Args: never
        Returns: Json
      }
      change_stop_status: {
        Args: { p_stop_id: string; p_new: Database["public"]["Enums"]["stop_status"]; p_reason?: string }
        Returns: Json
      }
      assign_stop: {
        Args: { p_stop_id: string; p_driver_id: string; p_override?: boolean }
        Returns: Json
      }
      unassign_stop: {
        Args: { p_stop_id: string }
        Returns: undefined
      }
      record_payment: {
        Args: { p_order_id: string; p_amount: number; p_method: string }
        Returns: Json
      }
      cancel_order: {
        Args: { p_order_id: string; p_reason: string }
        Returns: undefined
      }
      update_order: {
        Args: { p_order_id: string; p_payload: Json }
        Returns: Json
      }
      change_order_status: {
        Args: { p_order_id: string; p_new: Database["public"]["Enums"]["order_status"]; p_reason?: string }
        Returns: undefined
      }
      create_order: {
        Args: { p_payload: Json }
        Returns: Json
      }
      merge_customers: {
        Args: { p_keep: string; p_merge: string }
        Returns: undefined
      }
    }
    Enums: {
      order_status:
        | "new"
        | "confirmed"
        | "preparing"
        | "ready"
        | "out_for_delivery"
        | "picked_up"
        | "completed"
        | "cancelled"
      order_type: "pickup" | "delivery"
      payment_status: "unpaid" | "paid"
      stop_status:
        | "unassigned"
        | "assigned"
        | "out_for_delivery"
        | "delivered"
        | "failed"
      user_role: "admin" | "staff" | "driver"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DefaultSchema = Database["public"]

export type Tables<T extends keyof DefaultSchema["Tables"]> = DefaultSchema["Tables"][T]["Row"]
export type TablesInsert<T extends keyof DefaultSchema["Tables"]> = DefaultSchema["Tables"][T]["Insert"]
export type TablesUpdate<T extends keyof DefaultSchema["Tables"]> = DefaultSchema["Tables"][T]["Update"]
export type Enums<T extends keyof DefaultSchema["Enums"]> = DefaultSchema["Enums"][T]
