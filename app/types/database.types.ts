
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "alert_delivery": {
                  Row: {
                    "created_at": string,"id": string,"kind": Database["public"]['Enums']["alert_kind"],"operator_id": string,"result": string | null,"run": number,"sent_at": string | null,"service_date": string | null,"stop_sequence": number,"subscription_id": string,"trip_id": string | null,"trip_instance_id": string | null,"trip_ref": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"kind": Database["public"]['Enums']["alert_kind"],"operator_id": string,"result"?: string | null,"run"?: number,"sent_at"?: string | null,"service_date"?: string | null,"stop_sequence": number,"subscription_id": string,"trip_id"?: string | null,"trip_instance_id"?: string | null,"trip_ref"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"kind"?: Database["public"]['Enums']["alert_kind"],"operator_id"?: string,"result"?: string | null,"run"?: number,"sent_at"?: string | null,"service_date"?: string | null,"stop_sequence"?: number,"subscription_id"?: string,"trip_id"?: string | null,"trip_instance_id"?: string | null,"trip_ref"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "alert_delivery_operator_id_trip_instance_id_fkey"
      columns: ["operator_id","trip_instance_id"]
isOneToOne: false
      referencedRelation: "staff_trip_instance"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "alert_delivery_operator_id_trip_instance_id_fkey"
      columns: ["operator_id","trip_instance_id"]
isOneToOne: false
      referencedRelation: "trip_instance"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "alert_delivery_subscription_id_fkey"
      columns: ["subscription_id"]
isOneToOne: false
      referencedRelation: "subscription"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "alert_delivery_trip_fkey"
      columns: ["operator_id","trip_id"]
isOneToOne: false
      referencedRelation: "staff_trip"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "alert_delivery_trip_fkey"
      columns: ["operator_id","trip_id"]
isOneToOne: false
      referencedRelation: "trip"
      referencedColumns: ["operator_id","id"]
    }
                  ]
                },"api_notice": {
                  Row: {
                    "created_at": string,"key_family": string,"key_name": string,"operator_id": string,"person_at": string | null,"post_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"key_family": string,"key_name": string,"operator_id": string,"person_at"?: string | null,"post_id": string
                  }
                  Update: {
                    "created_at"?: string,"key_family"?: string,"key_name"?: string,"operator_id"?: string,"person_at"?: string | null,"post_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "api_notice_operator_id_fkey"
      columns: ["operator_id"]
isOneToOne: false
      referencedRelation: "operator"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "api_notice_post_id_fkey"
      columns: ["post_id"]
isOneToOne: true
      referencedRelation: "post"
      referencedColumns: ["id"]
    }
                  ]
                },"app_version_policy": {
                  Row: {
                    "app": string,"latest_build": number,"min_build": number,"note": string | null,"platform": string
                  }
                  ComputedFields: never
                  Insert: {
                    "app": string,"latest_build"?: number,"min_build": number,"note"?: string | null,"platform": string
                  }
                  Update: {
                    "app"?: string,"latest_build"?: number,"min_build"?: number,"note"?: string | null,"platform"?: string
                  }
                  Relationships: [
                    
                  ]
                },"audience": {
                  Row: {
                    "created_at": string,"id": string,"name": NonNullable<Json>,"operator_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"name": NonNullable<Json>,"operator_id": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"name"?: NonNullable<Json>,"operator_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "audience_operator_id_fkey"
      columns: ["operator_id"]
isOneToOne: false
      referencedRelation: "operator"
      referencedColumns: ["id"]
    }
                  ]
                },"audience_route": {
                  Row: {
                    "audience_id": string,"can_see_map": boolean,"operator_id": string,"route_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "audience_id": string,"can_see_map"?: boolean,"operator_id": string,"route_id": string
                  }
                  Update: {
                    "audience_id"?: string,"can_see_map"?: boolean,"operator_id"?: string,"route_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "audience_route_operator_id_audience_id_fkey"
      columns: ["operator_id","audience_id"]
isOneToOne: false
      referencedRelation: "audience"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "audience_route_operator_id_route_id_fkey"
      columns: ["operator_id","route_id"]
isOneToOne: false
      referencedRelation: "route"
      referencedColumns: ["operator_id","id"]
    }
                  ]
                },"boarding_event": {
                  Row: {
                    "created_at": string,"id": string,"kind": Database["public"]['Enums']["boarding_event_kind"],"occurred_at": string,"operator_id": string,"source_event_id": string | null,"stop_sequence": number | null,"tag_id": string,"trip_instance_id": string | null,"vehicle_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"kind": Database["public"]['Enums']["boarding_event_kind"],"occurred_at": string,"operator_id": string,"source_event_id"?: string | null,"stop_sequence"?: number | null,"tag_id": string,"trip_instance_id"?: string | null,"vehicle_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"kind"?: Database["public"]['Enums']["boarding_event_kind"],"occurred_at"?: string,"operator_id"?: string,"source_event_id"?: string | null,"stop_sequence"?: number | null,"tag_id"?: string,"trip_instance_id"?: string | null,"vehicle_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "boarding_event_operator_id_tag_id_fkey"
      columns: ["operator_id","tag_id"]
isOneToOne: false
      referencedRelation: "tag"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "boarding_event_operator_id_trip_instance_id_fkey"
      columns: ["operator_id","trip_instance_id"]
isOneToOne: false
      referencedRelation: "staff_trip_instance"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "boarding_event_operator_id_trip_instance_id_fkey"
      columns: ["operator_id","trip_instance_id"]
isOneToOne: false
      referencedRelation: "trip_instance"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "boarding_event_operator_id_vehicle_id_fkey"
      columns: ["operator_id","vehicle_id"]
isOneToOne: false
      referencedRelation: "vehicle"
      referencedColumns: ["operator_id","id"]
    }
                  ]
                },"bus_screen": {
                  Row: {
                    "created_at": string,"created_by": string | null,"device_id": string,"operator_id": string,"user_id": string,"vehicle_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"device_id": string,"operator_id": string,"user_id": string,"vehicle_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"device_id"?: string,"operator_id"?: string,"user_id"?: string,"vehicle_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "bus_screen_operator_id_user_id_fkey"
      columns: ["operator_id","user_id"]
isOneToOne: false
      referencedRelation: "staff_role"
      referencedColumns: ["operator_id","user_id"]
    },{
      foreignKeyName: "bus_screen_operator_id_vehicle_id_fkey"
      columns: ["operator_id","vehicle_id"]
isOneToOne: true
      referencedRelation: "vehicle"
      referencedColumns: ["operator_id","id"]
    }
                  ]
                },"calendar_exception": {
                  Row: {
                    "calendar_id": string,"created_at": string,"end_date": string,"id": string,"operator_id": string,"reason": string | null,"start_date": string,"type": Database["public"]['Enums']["calendar_exception_type"]
                  }
                  ComputedFields: never
                  Insert: {
                    "calendar_id": string,"created_at"?: string,"end_date": string,"id"?: string,"operator_id": string,"reason"?: string | null,"start_date": string,"type": Database["public"]['Enums']["calendar_exception_type"]
                  }
                  Update: {
                    "calendar_id"?: string,"created_at"?: string,"end_date"?: string,"id"?: string,"operator_id"?: string,"reason"?: string | null,"start_date"?: string,"type"?: Database["public"]['Enums']["calendar_exception_type"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "calendar_exception_operator_id_calendar_id_fkey"
      columns: ["operator_id","calendar_id"]
isOneToOne: false
      referencedRelation: "service_calendar"
      referencedColumns: ["operator_id","id"]
    }
                  ]
                },"catalog_change": {
                  Row: {
                    "changed_at": string,"deleted": boolean,"operator_id": string,"part": string,"row_id": string | null,"table_name": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "changed_at"?: string,"deleted"?: boolean,"operator_id": string,"part": string,"row_id"?: string | null,"table_name": string,"version": number
                  }
                  Update: {
                    "changed_at"?: string,"deleted"?: boolean,"operator_id"?: string,"part"?: string,"row_id"?: string | null,"table_name"?: string,"version"?: number
                  }
                  Relationships: [
                    
                  ]
                },"catalog_version": {
                  Row: {
                    "operator_id": string,"places": number,"posts": number,"timetable": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "operator_id": string,"places"?: number,"posts"?: number,"timetable"?: number,"updated_at"?: string
                  }
                  Update: {
                    "operator_id"?: string,"places"?: number,"posts"?: number,"timetable"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "catalog_version_operator_id_fkey"
      columns: ["operator_id"]
isOneToOne: true
      referencedRelation: "operator"
      referencedColumns: ["id"]
    }
                  ]
                },"checklist": {
                  Row: {
                    "active": boolean,"created_at": string,"id": string,"moment": Database["public"]['Enums']["checklist_moment"],"name": NonNullable<Json>,"operator_id": string,"sort_order": number,"template": string | null,"template_kind": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"created_at"?: string,"id"?: string,"moment": Database["public"]['Enums']["checklist_moment"],"name": NonNullable<Json>,"operator_id": string,"sort_order"?: number,"template"?: string | null,"template_kind"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"created_at"?: string,"id"?: string,"moment"?: Database["public"]['Enums']["checklist_moment"],"name"?: NonNullable<Json>,"operator_id"?: string,"sort_order"?: number,"template"?: string | null,"template_kind"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "checklist_operator_id_fkey"
      columns: ["operator_id"]
isOneToOne: false
      referencedRelation: "operator"
      referencedColumns: ["id"]
    }
                  ]
                },"checklist_item": {
                  Row: {
                    "blocks_start": boolean,"checklist_id": string,"created_at": string,"expected": Json | null,"help": Json | null,"id": string,"key": string | null,"kind": Database["public"]['Enums']["checklist_item_kind"],"label": NonNullable<Json>,"operator_id": string,"options": Json | null,"position": number,"prefill": string | null,"required": boolean,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "blocks_start"?: boolean,"checklist_id": string,"created_at"?: string,"expected"?: Json | null,"help"?: Json | null,"id"?: string,"key"?: string | null,"kind": Database["public"]['Enums']["checklist_item_kind"],"label": NonNullable<Json>,"operator_id": string,"options"?: Json | null,"position"?: number,"prefill"?: string | null,"required"?: boolean,"updated_at"?: string
                  }
                  Update: {
                    "blocks_start"?: boolean,"checklist_id"?: string,"created_at"?: string,"expected"?: Json | null,"help"?: Json | null,"id"?: string,"key"?: string | null,"kind"?: Database["public"]['Enums']["checklist_item_kind"],"label"?: NonNullable<Json>,"operator_id"?: string,"options"?: Json | null,"position"?: number,"prefill"?: string | null,"required"?: boolean,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "checklist_item_operator_id_checklist_id_fkey"
      columns: ["operator_id","checklist_id"]
isOneToOne: false
      referencedRelation: "checklist"
      referencedColumns: ["operator_id","id"]
    }
                  ]
                },"checklist_record": {
                  Row: {
                    "answers": NonNullable<Json>,"blocking_failed": boolean,"checked_at": string,"checklist_id": string | null,"checklist_name": NonNullable<Json>,"cleared_by_record_id": string | null,"client_id": string | null,"confirmed_at": string | null,"confirmed_by": string | null,"created_at": string,"device_id": string | null,"id": string,"moment": Database["public"]['Enums']["checklist_moment"],"operator_id": string,"passed": boolean,"shift_id": string | null,"template": string | null,"template_kind": string | null,"trip_instance_id": string | null,"user_id": string | null,"user_name": string | null,"vehicle_id": string | null,"vehicle_name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "answers": NonNullable<Json>,"blocking_failed": boolean,"checked_at"?: string,"checklist_id"?: string | null,"checklist_name": NonNullable<Json>,"cleared_by_record_id"?: string | null,"client_id"?: string | null,"confirmed_at"?: string | null,"confirmed_by"?: string | null,"created_at"?: string,"device_id"?: string | null,"id"?: string,"moment": Database["public"]['Enums']["checklist_moment"],"operator_id": string,"passed": boolean,"shift_id"?: string | null,"template"?: string | null,"template_kind"?: string | null,"trip_instance_id"?: string | null,"user_id"?: string | null,"user_name"?: string | null,"vehicle_id"?: string | null,"vehicle_name": string
                  }
                  Update: {
                    "answers"?: NonNullable<Json>,"blocking_failed"?: boolean,"checked_at"?: string,"checklist_id"?: string | null,"checklist_name"?: NonNullable<Json>,"cleared_by_record_id"?: string | null,"client_id"?: string | null,"confirmed_at"?: string | null,"confirmed_by"?: string | null,"created_at"?: string,"device_id"?: string | null,"id"?: string,"moment"?: Database["public"]['Enums']["checklist_moment"],"operator_id"?: string,"passed"?: boolean,"shift_id"?: string | null,"template"?: string | null,"template_kind"?: string | null,"trip_instance_id"?: string | null,"user_id"?: string | null,"user_name"?: string | null,"vehicle_id"?: string | null,"vehicle_name"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "checklist_record_cleared_by_record_id_fkey"
      columns: ["cleared_by_record_id"]
isOneToOne: false
      referencedRelation: "checklist_record"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "checklist_record_operator_id_checklist_id_fkey"
      columns: ["operator_id","checklist_id"]
isOneToOne: false
      referencedRelation: "checklist"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "checklist_record_operator_id_fkey"
      columns: ["operator_id"]
isOneToOne: false
      referencedRelation: "operator"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "checklist_record_operator_id_shift_id_fkey"
      columns: ["operator_id","shift_id"]
isOneToOne: false
      referencedRelation: "shift"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "checklist_record_operator_id_trip_instance_id_fkey"
      columns: ["operator_id","trip_instance_id"]
isOneToOne: false
      referencedRelation: "staff_trip_instance"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "checklist_record_operator_id_trip_instance_id_fkey"
      columns: ["operator_id","trip_instance_id"]
isOneToOne: false
      referencedRelation: "trip_instance"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "checklist_record_operator_id_vehicle_id_fkey"
      columns: ["operator_id","vehicle_id"]
isOneToOne: false
      referencedRelation: "vehicle"
      referencedColumns: ["operator_id","id"]
    }
                  ]
                },"checklist_vehicle": {
                  Row: {
                    "checklist_id": string,"operator_id": string,"vehicle_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "checklist_id": string,"operator_id": string,"vehicle_id": string
                  }
                  Update: {
                    "checklist_id"?: string,"operator_id"?: string,"vehicle_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "checklist_vehicle_operator_id_checklist_id_fkey"
      columns: ["operator_id","checklist_id"]
isOneToOne: false
      referencedRelation: "checklist"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "checklist_vehicle_operator_id_vehicle_id_fkey"
      columns: ["operator_id","vehicle_id"]
isOneToOne: false
      referencedRelation: "vehicle"
      referencedColumns: ["operator_id","id"]
    }
                  ]
                },"crew_notice": {
                  Row: {
                    "body": string,"created_at": string,"created_by": string | null,"id": string,"operator_id": string,"trip_instance_id": string | null,"user_id": string | null,"withdrawn_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"operator_id": string,"trip_instance_id"?: string | null,"user_id"?: string | null,"withdrawn_at"?: string | null
                  }
                  Update: {
                    "body"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"operator_id"?: string,"trip_instance_id"?: string | null,"user_id"?: string | null,"withdrawn_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "crew_notice_operator_id_fkey"
      columns: ["operator_id"]
isOneToOne: false
      referencedRelation: "operator"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "crew_notice_operator_id_user_id_fkey"
      columns: ["operator_id","user_id"]
isOneToOne: false
      referencedRelation: "staff_role"
      referencedColumns: ["operator_id","user_id"]
    },{
      foreignKeyName: "crew_notice_trip_instance_fkey"
      columns: ["operator_id","trip_instance_id"]
isOneToOne: false
      referencedRelation: "staff_trip_instance"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "crew_notice_trip_instance_fkey"
      columns: ["operator_id","trip_instance_id"]
isOneToOne: false
      referencedRelation: "trip_instance"
      referencedColumns: ["operator_id","id"]
    }
                  ]
                },"crew_notice_read": {
                  Row: {
                    "notice_id": string,"operator_id": string,"read_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "notice_id": string,"operator_id": string,"read_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "notice_id"?: string,"operator_id"?: string,"read_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "crew_notice_read_operator_id_notice_id_fkey"
      columns: ["operator_id","notice_id"]
isOneToOne: false
      referencedRelation: "crew_notice"
      referencedColumns: ["operator_id","id"]
    }
                  ]
                },"crew_push_setting": {
                  Row: {
                    "operator_id": string,"plan_changes": boolean,"shift_reminder": boolean,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "operator_id": string,"plan_changes"?: boolean,"shift_reminder"?: boolean,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "operator_id"?: string,"plan_changes"?: boolean,"shift_reminder"?: boolean,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "crew_push_setting_operator_id_user_id_fkey"
      columns: ["operator_id","user_id"]
isOneToOne: true
      referencedRelation: "staff_role"
      referencedColumns: ["operator_id","user_id"]
    }
                  ]
                },"device": {
                  Row: {
                    "created_at": string,"id": string,"language": string | null,"last_seen_at": string,"platform": Database["public"]['Enums']["device_platform"] | null,"push_token": string | null,"retention_warned_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id": string,"language"?: string | null,"last_seen_at"?: string,"platform"?: Database["public"]['Enums']["device_platform"] | null,"push_token"?: string | null,"retention_warned_at"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"language"?: string | null,"last_seen_at"?: string,"platform"?: Database["public"]['Enums']["device_platform"] | null,"push_token"?: string | null,"retention_warned_at"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"driver_vehicle": {
                  Row: {
                    "created_at": string,"operator_id": string,"user_id": string,"vehicle_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"operator_id": string,"user_id": string,"vehicle_id": string
                  }
                  Update: {
                    "created_at"?: string,"operator_id"?: string,"user_id"?: string,"vehicle_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "driver_vehicle_operator_id_user_id_fkey"
      columns: ["operator_id","user_id"]
isOneToOne: false
      referencedRelation: "staff_role"
      referencedColumns: ["operator_id","user_id"]
    },{
      foreignKeyName: "driver_vehicle_operator_id_vehicle_id_fkey"
      columns: ["operator_id","vehicle_id"]
isOneToOne: false
      referencedRelation: "vehicle"
      referencedColumns: ["operator_id","id"]
    }
                  ]
                },"follow_notice": {
                  Row: {
                    "audience_id": string | null,"audience_name": Json | null,"created_at": string,"device_id": string,"feed_key": string | null,"id": string,"kind": Database["public"]['Enums']["follow_notice_kind"],"nearby_stop_id": string | null,"nearby_stop_name": Json | null,"nearby_stop_ref": string | null,"new_subscription_id": string | null,"new_trip_id": string | null,"new_trip_stop_time": number | null,"operator_id": string,"pushed_at": string | null,"read_at": string | null,"reason": Database["public"]['Enums']["follow_notice_reason"],"route_ids": (string)[],"route_names": NonNullable<Json>,"route_refs": (string)[] | null,"scope": Database["public"]['Enums']["follow_scope"],"stop_id": string | null,"stop_name": Json | null,"stop_ref": string | null,"subscription_id": string,"trip_id": string | null,"trip_instance_id": string | null,"trip_ref": string | null,"trip_start_time": number | null,"trip_stop_time": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "audience_id"?: string | null,"audience_name"?: Json | null,"created_at"?: string,"device_id": string,"feed_key"?: string | null,"id"?: string,"kind": Database["public"]['Enums']["follow_notice_kind"],"nearby_stop_id"?: string | null,"nearby_stop_name"?: Json | null,"nearby_stop_ref"?: string | null,"new_subscription_id"?: string | null,"new_trip_id"?: string | null,"new_trip_stop_time"?: number | null,"operator_id": string,"pushed_at"?: string | null,"read_at"?: string | null,"reason": Database["public"]['Enums']["follow_notice_reason"],"route_ids"?: (string)[],"route_names"?: NonNullable<Json>,"route_refs"?: (string)[] | null,"scope": Database["public"]['Enums']["follow_scope"],"stop_id"?: string | null,"stop_name"?: Json | null,"stop_ref"?: string | null,"subscription_id": string,"trip_id"?: string | null,"trip_instance_id"?: string | null,"trip_ref"?: string | null,"trip_start_time"?: number | null,"trip_stop_time"?: number | null
                  }
                  Update: {
                    "audience_id"?: string | null,"audience_name"?: Json | null,"created_at"?: string,"device_id"?: string,"feed_key"?: string | null,"id"?: string,"kind"?: Database["public"]['Enums']["follow_notice_kind"],"nearby_stop_id"?: string | null,"nearby_stop_name"?: Json | null,"nearby_stop_ref"?: string | null,"new_subscription_id"?: string | null,"new_trip_id"?: string | null,"new_trip_stop_time"?: number | null,"operator_id"?: string,"pushed_at"?: string | null,"read_at"?: string | null,"reason"?: Database["public"]['Enums']["follow_notice_reason"],"route_ids"?: (string)[],"route_names"?: NonNullable<Json>,"route_refs"?: (string)[] | null,"scope"?: Database["public"]['Enums']["follow_scope"],"stop_id"?: string | null,"stop_name"?: Json | null,"stop_ref"?: string | null,"subscription_id"?: string,"trip_id"?: string | null,"trip_instance_id"?: string | null,"trip_ref"?: string | null,"trip_start_time"?: number | null,"trip_stop_time"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "follow_notice_device_id_fkey"
      columns: ["device_id"]
isOneToOne: false
      referencedRelation: "device"
      referencedColumns: ["id"]
    }
                  ]
                },"gtfs_feed": {
                  Row: {
                    "checked_at": string,"content_hash": string | null,"ends_on": string | null,"feed_code": string,"findings": NonNullable<Json>,"licence": string | null,"operator_id": string | null,"problems": NonNullable<Json>,"published_at": string | null,"realtime": Json | null,"route_ids": (string)[],"sha256": string | null,"size_bytes": number | null,"starts_on": string | null,"status": string,"storage_claim": string | null,"storage_key": string | null,"storage_since": string | null,"version": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "checked_at"?: string,"content_hash"?: string | null,"ends_on"?: string | null,"feed_code": string,"findings"?: NonNullable<Json>,"licence"?: string | null,"operator_id"?: string | null,"problems"?: NonNullable<Json>,"published_at"?: string | null,"realtime"?: Json | null,"route_ids"?: (string)[],"sha256"?: string | null,"size_bytes"?: number | null,"starts_on"?: string | null,"status"?: string,"storage_claim"?: string | null,"storage_key"?: string | null,"storage_since"?: string | null,"version"?: string | null
                  }
                  Update: {
                    "checked_at"?: string,"content_hash"?: string | null,"ends_on"?: string | null,"feed_code"?: string,"findings"?: NonNullable<Json>,"licence"?: string | null,"operator_id"?: string | null,"problems"?: NonNullable<Json>,"published_at"?: string | null,"realtime"?: Json | null,"route_ids"?: (string)[],"sha256"?: string | null,"size_bytes"?: number | null,"starts_on"?: string | null,"status"?: string,"storage_claim"?: string | null,"storage_key"?: string | null,"storage_since"?: string | null,"version"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "gtfs_feed_operator_id_fkey"
      columns: ["operator_id"]
isOneToOne: true
      referencedRelation: "operator"
      referencedColumns: ["id"]
    }
                  ]
                },"gtfs_provider": {
                  Row: {
                    "id": string,"licence_id": string | null,"name": NonNullable<Json>,"url": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id": string,"licence_id"?: string | null,"name": NonNullable<Json>,"url": string
                  }
                  Update: {
                    "id"?: string,"licence_id"?: string | null,"name"?: NonNullable<Json>,"url"?: string
                  }
                  Relationships: [
                    
                  ]
                },"gtfs_publication": {
                  Row: {
                    "contact_email": string | null,"corporate_number": string | null,"created_at": string,"enabled": boolean,"feed_code": string,"licence": string,"operator_id": string,"phone": string | null,"updated_at": string,"website": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "contact_email"?: string | null,"corporate_number"?: string | null,"created_at"?: string,"enabled"?: boolean,"feed_code"?: string,"licence"?: string,"operator_id": string,"phone"?: string | null,"updated_at"?: string,"website"?: string | null
                  }
                  Update: {
                    "contact_email"?: string | null,"corporate_number"?: string | null,"created_at"?: string,"enabled"?: boolean,"feed_code"?: string,"licence"?: string,"operator_id"?: string,"phone"?: string | null,"updated_at"?: string,"website"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "gtfs_publication_operator_id_fkey"
      columns: ["operator_id"]
isOneToOne: true
      referencedRelation: "operator"
      referencedColumns: ["id"]
    }
                  ]
                },"gtfs_source": {
                  Row: {
                    "access": string,"created_at": string,"excluded_reason": string | null,"failed_since": string | null,"feed_id": string,"feed_key": string | null,"feed_name": string | null,"feed_page_url": string | null,"id": string,"last_checked_at": string | null,"last_error": string | null,"licence_id": string | null,"licence_url": string | null,"operator_id": string | null,"organization_id": string,"organization_name": string | null,"organization_url": string | null,"pref_id": number | null,"provider": string,"realtime": NonNullable<Json>,"status": Database["public"]['Enums']["gtfs_source_status"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "access"?: string,"created_at"?: string,"excluded_reason"?: string | null,"failed_since"?: string | null,"feed_id": string,"feed_key"?: string | null,"feed_name"?: string | null,"feed_page_url"?: string | null,"id"?: string,"last_checked_at"?: string | null,"last_error"?: string | null,"licence_id"?: string | null,"licence_url"?: string | null,"operator_id"?: string | null,"organization_id": string,"organization_name"?: string | null,"organization_url"?: string | null,"pref_id"?: number | null,"provider"?: string,"realtime"?: NonNullable<Json>,"status"?: Database["public"]['Enums']["gtfs_source_status"],"updated_at"?: string
                  }
                  Update: {
                    "access"?: string,"created_at"?: string,"excluded_reason"?: string | null,"failed_since"?: string | null,"feed_id"?: string,"feed_key"?: string | null,"feed_name"?: string | null,"feed_page_url"?: string | null,"id"?: string,"last_checked_at"?: string | null,"last_error"?: string | null,"licence_id"?: string | null,"licence_url"?: string | null,"operator_id"?: string | null,"organization_id"?: string,"organization_name"?: string | null,"organization_url"?: string | null,"pref_id"?: number | null,"provider"?: string,"realtime"?: NonNullable<Json>,"status"?: Database["public"]['Enums']["gtfs_source_status"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "gtfs_source_operator_id_fkey"
      columns: ["operator_id"]
isOneToOne: false
      referencedRelation: "operator"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "gtfs_source_provider_fkey"
      columns: ["provider"]
isOneToOne: false
      referencedRelation: "gtfs_provider"
      referencedColumns: ["id"]
    }
                  ]
                },"gtfs_source_version": {
                  Row: {
                    "applied_at": string | null,"created_at": string,"ends_on": string | null,"feed_version": string | null,"fetched_at": string,"file_uid": string,"id": string,"last_updated_at": string | null,"published_at": string | null,"rid": string,"sha256": string | null,"size_bytes": number | null,"source_id": string,"starts_on": string | null,"status": Database["public"]['Enums']["gtfs_version_status"],"storage_key": string | null,"timetable_file": Json | null,"validation": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "applied_at"?: string | null,"created_at"?: string,"ends_on"?: string | null,"feed_version"?: string | null,"fetched_at"?: string,"file_uid": string,"id"?: string,"last_updated_at"?: string | null,"published_at"?: string | null,"rid": string,"sha256"?: string | null,"size_bytes"?: number | null,"source_id": string,"starts_on"?: string | null,"status": Database["public"]['Enums']["gtfs_version_status"],"storage_key"?: string | null,"timetable_file"?: Json | null,"validation"?: NonNullable<Json>
                  }
                  Update: {
                    "applied_at"?: string | null,"created_at"?: string,"ends_on"?: string | null,"feed_version"?: string | null,"fetched_at"?: string,"file_uid"?: string,"id"?: string,"last_updated_at"?: string | null,"published_at"?: string | null,"rid"?: string,"sha256"?: string | null,"size_bytes"?: number | null,"source_id"?: string,"starts_on"?: string | null,"status"?: Database["public"]['Enums']["gtfs_version_status"],"storage_key"?: string | null,"timetable_file"?: Json | null,"validation"?: NonNullable<Json>
                  }
                  Relationships: [
                    {
      foreignKeyName: "gtfs_source_version_source_id_fkey"
      columns: ["source_id"]
isOneToOne: false
      referencedRelation: "gtfs_source"
      referencedColumns: ["id"]
    }
                  ]
                },"invite_code": {
                  Row: {
                    "audience_id": string,"code_hash": string,"created_at": string,"created_by": string | null,"expires_at": string | null,"id": string,"label": string | null,"max_uses": number | null,"operator_id": string,"revoked_at": string | null,"uses": number
                  }
                  ComputedFields: never
                  Insert: {
                    "audience_id": string,"code_hash": string,"created_at"?: string,"created_by"?: string | null,"expires_at"?: string | null,"id"?: string,"label"?: string | null,"max_uses"?: number | null,"operator_id": string,"revoked_at"?: string | null,"uses"?: number
                  }
                  Update: {
                    "audience_id"?: string,"code_hash"?: string,"created_at"?: string,"created_by"?: string | null,"expires_at"?: string | null,"id"?: string,"label"?: string | null,"max_uses"?: number | null,"operator_id"?: string,"revoked_at"?: string | null,"uses"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "invite_code_operator_id_audience_id_fkey"
      columns: ["operator_id","audience_id"]
isOneToOne: false
      referencedRelation: "audience"
      referencedColumns: ["operator_id","id"]
    }
                  ]
                },"late_message": {
                  Row: {
                    "created_at": string,"ended_at": string | null,"ended_how": string | null,"goes_out_at": string,"id": string,"minutes": number,"operator_id": string,"post_id": string | null,"reason": Database["public"]['Enums']["late_reason"],"sent_at": string | null,"trip_instance_id": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"ended_at"?: string | null,"ended_how"?: string | null,"goes_out_at": string,"id": string,"minutes": number,"operator_id": string,"post_id"?: string | null,"reason": Database["public"]['Enums']["late_reason"],"sent_at"?: string | null,"trip_instance_id": string,"user_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"ended_at"?: string | null,"ended_how"?: string | null,"goes_out_at"?: string,"id"?: string,"minutes"?: number,"operator_id"?: string,"post_id"?: string | null,"reason"?: Database["public"]['Enums']["late_reason"],"sent_at"?: string | null,"trip_instance_id"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "late_message_operator_id_trip_instance_id_fkey"
      columns: ["operator_id","trip_instance_id"]
isOneToOne: false
      referencedRelation: "staff_trip_instance"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "late_message_operator_id_trip_instance_id_fkey"
      columns: ["operator_id","trip_instance_id"]
isOneToOne: false
      referencedRelation: "trip_instance"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "late_message_post_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "post"
      referencedColumns: ["id"]
    }
                  ]
                },"membership": {
                  Row: {
                    "audience_id": string,"device_id": string,"id": string,"invite_code_id": string | null,"joined_at": string,"operator_id": string,"revoked_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "audience_id": string,"device_id": string,"id"?: string,"invite_code_id"?: string | null,"joined_at"?: string,"operator_id": string,"revoked_at"?: string | null
                  }
                  Update: {
                    "audience_id"?: string,"device_id"?: string,"id"?: string,"invite_code_id"?: string | null,"joined_at"?: string,"operator_id"?: string,"revoked_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "membership_device_id_fkey"
      columns: ["device_id"]
isOneToOne: false
      referencedRelation: "device"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "membership_invite_code_id_fkey"
      columns: ["invite_code_id"]
isOneToOne: false
      referencedRelation: "invite_code"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "membership_operator_id_audience_id_fkey"
      columns: ["operator_id","audience_id"]
isOneToOne: false
      referencedRelation: "audience"
      referencedColumns: ["operator_id","id"]
    }
                  ]
                },"national_holiday": {
                  Row: {
                    "created_at": string,"date": string,"name": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"date": string,"name": NonNullable<Json>
                  }
                  Update: {
                    "created_at"?: string,"date"?: string,"name"?: NonNullable<Json>
                  }
                  Relationships: [
                    
                  ]
                },"operator": {
                  Row: {
                    "alcohol_check_hours": number,"alcohol_check_kind": string,"boarding_check_enabled": boolean,"branding": NonNullable<Json>,"created_at": string,"crew_quiet_from": string | null,"crew_quiet_to": string | null,"crew_reminder_minutes": number | null,"crew_rider_messages": boolean,"default_visibility": Database["public"]['Enums']["route_visibility"],"id": string,"languages": (string)[],"listed_in_search": boolean,"name": NonNullable<Json>,"plan": string,"shift_end_margin_minutes": number,"shift_idle_end_minutes": number,"shift_log_retention_days": number,"slug": string,"source": string,"timezone": string,"trip_track_retention_days": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "alcohol_check_hours"?: number,"alcohol_check_kind"?: string,"boarding_check_enabled"?: boolean,"branding"?: NonNullable<Json>,"created_at"?: string,"crew_quiet_from"?: string | null,"crew_quiet_to"?: string | null,"crew_reminder_minutes"?: number | null,"crew_rider_messages"?: boolean,"default_visibility"?: Database["public"]['Enums']["route_visibility"],"id"?: string,"languages"?: (string)[],"listed_in_search"?: boolean,"name": NonNullable<Json>,"plan"?: string,"shift_end_margin_minutes"?: number,"shift_idle_end_minutes"?: number,"shift_log_retention_days"?: number,"slug": string,"source"?: string,"timezone"?: string,"trip_track_retention_days"?: number,"updated_at"?: string
                  }
                  Update: {
                    "alcohol_check_hours"?: number,"alcohol_check_kind"?: string,"boarding_check_enabled"?: boolean,"branding"?: NonNullable<Json>,"created_at"?: string,"crew_quiet_from"?: string | null,"crew_quiet_to"?: string | null,"crew_reminder_minutes"?: number | null,"crew_rider_messages"?: boolean,"default_visibility"?: Database["public"]['Enums']["route_visibility"],"id"?: string,"languages"?: (string)[],"listed_in_search"?: boolean,"name"?: NonNullable<Json>,"plan"?: string,"shift_end_margin_minutes"?: number,"shift_idle_end_minutes"?: number,"shift_log_retention_days"?: number,"slug"?: string,"source"?: string,"timezone"?: string,"trip_track_retention_days"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "operator_plan_fkey"
      columns: ["plan"]
isOneToOne: false
      referencedRelation: "plan"
      referencedColumns: ["key"]
    }
                  ]
                },"operator_bus_count": {
                  Row: {
                    "declared_buses": number,"operator_id": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "declared_buses": number,"operator_id": string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "declared_buses"?: number,"operator_id"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "operator_bus_count_operator_id_fkey"
      columns: ["operator_id"]
isOneToOne: true
      referencedRelation: "operator"
      referencedColumns: ["id"]
    }
                  ]
                },"operator_entitlement_override": {
                  Row: {
                    "created_at": string,"key": string,"operator_id": string,"reason": string,"set_by": string | null,"updated_at": string,"valid_until": string | null,"value": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"key": string,"operator_id": string,"reason": string,"set_by"?: string | null,"updated_at"?: string,"valid_until"?: string | null,"value": NonNullable<Json>
                  }
                  Update: {
                    "created_at"?: string,"key"?: string,"operator_id"?: string,"reason"?: string,"set_by"?: string | null,"updated_at"?: string,"valid_until"?: string | null,"value"?: NonNullable<Json>
                  }
                  Relationships: [
                    {
      foreignKeyName: "operator_entitlement_override_operator_id_fkey"
      columns: ["operator_id"]
isOneToOne: false
      referencedRelation: "operator"
      referencedColumns: ["id"]
    }
                  ]
                },"operator_link": {
                  Row: {
                    "created_at": string,"id": string,"label": NonNullable<Json>,"operator_id": string,"sort_order": number,"url": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"label": NonNullable<Json>,"operator_id": string,"sort_order"?: number,"url": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"label"?: NonNullable<Json>,"operator_id"?: string,"sort_order"?: number,"url"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "operator_link_operator_id_fkey"
      columns: ["operator_id"]
isOneToOne: false
      referencedRelation: "operator"
      referencedColumns: ["id"]
    }
                  ]
                },"operator_slug_history": {
                  Row: {
                    "operator_id": string | null,"retired_at": string,"slug": string
                  }
                  ComputedFields: never
                  Insert: {
                    "operator_id"?: string | null,"retired_at"?: string,"slug": string
                  }
                  Update: {
                    "operator_id"?: string | null,"retired_at"?: string,"slug"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "operator_slug_history_operator_id_fkey"
      columns: ["operator_id"]
isOneToOne: false
      referencedRelation: "operator"
      referencedColumns: ["id"]
    }
                  ]
                },"pattern_stop": {
                  Row: {
                    "arrival_offset": number,"departure_offset": number,"dist_along_shape": number | null,"operator_id": string,"pattern_id": string,"stop_id": string,"stop_sequence": number
                  }
                  ComputedFields: never
                  Insert: {
                    "arrival_offset": number,"departure_offset": number,"dist_along_shape"?: number | null,"operator_id": string,"pattern_id": string,"stop_id": string,"stop_sequence": number
                  }
                  Update: {
                    "arrival_offset"?: number,"departure_offset"?: number,"dist_along_shape"?: number | null,"operator_id"?: string,"pattern_id"?: string,"stop_id"?: string,"stop_sequence"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "pattern_stop_operator_id_pattern_id_fkey"
      columns: ["operator_id","pattern_id"]
isOneToOne: false
      referencedRelation: "trip_pattern"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "pattern_stop_operator_id_stop_id_fkey"
      columns: ["operator_id","stop_id"]
isOneToOne: false
      referencedRelation: "stop"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "pattern_stop_operator_id_stop_id_fkey"
      columns: ["operator_id","stop_id"]
isOneToOne: false
      referencedRelation: "stop_location"
      referencedColumns: ["operator_id","id"]
    }
                  ]
                },"plan": {
                  Row: {
                    "entitlements": NonNullable<Json>,"key": string,"name": NonNullable<Json>,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "entitlements": NonNullable<Json>,"key": string,"name": NonNullable<Json>,"sort_order"?: number
                  }
                  Update: {
                    "entitlements"?: NonNullable<Json>,"key"?: string,"name"?: NonNullable<Json>,"sort_order"?: number
                  }
                  Relationships: [
                    
                  ]
                },"planned_shift": {
                  Row: {
                    "changed_by_hand": boolean,"created_at": string,"created_by": string | null,"ends_at": string,"id": string,"note": string | null,"operator_id": string,"service_date": string,"start_set_at": string,"starts_at": string,"updated_at": string,"user_id": string | null,"vehicle_id": string | null,"weekly_shift_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "changed_by_hand"?: boolean,"created_at"?: string,"created_by"?: string | null,"ends_at": string,"id"?: string,"note"?: string | null,"operator_id": string,"service_date": string,"start_set_at"?: string,"starts_at": string,"updated_at"?: string,"user_id"?: string | null,"vehicle_id"?: string | null,"weekly_shift_id"?: string | null
                  }
                  Update: {
                    "changed_by_hand"?: boolean,"created_at"?: string,"created_by"?: string | null,"ends_at"?: string,"id"?: string,"note"?: string | null,"operator_id"?: string,"service_date"?: string,"start_set_at"?: string,"starts_at"?: string,"updated_at"?: string,"user_id"?: string | null,"vehicle_id"?: string | null,"weekly_shift_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "planned_shift_operator_id_fkey"
      columns: ["operator_id"]
isOneToOne: false
      referencedRelation: "operator"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "planned_shift_operator_id_user_id_fkey"
      columns: ["operator_id","user_id"]
isOneToOne: false
      referencedRelation: "staff_role"
      referencedColumns: ["operator_id","user_id"]
    },{
      foreignKeyName: "planned_shift_operator_id_vehicle_id_fkey"
      columns: ["operator_id","vehicle_id"]
isOneToOne: false
      referencedRelation: "vehicle"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "planned_shift_operator_id_weekly_shift_id_fkey"
      columns: ["operator_id","weekly_shift_id"]
isOneToOne: false
      referencedRelation: "weekly_shift"
      referencedColumns: ["operator_id","id"]
    }
                  ]
                },"planned_shift_timetable_trip": {
                  Row: {
                    "operator_id": string,"planned_shift_id": string,"trip_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "operator_id": string,"planned_shift_id": string,"trip_id": string
                  }
                  Update: {
                    "operator_id"?: string,"planned_shift_id"?: string,"trip_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "planned_shift_timetable_trip_operator_id_planned_shift_id_fkey"
      columns: ["operator_id","planned_shift_id"]
isOneToOne: false
      referencedRelation: "planned_shift"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "planned_shift_timetable_trip_operator_id_trip_id_fkey"
      columns: ["operator_id","trip_id"]
isOneToOne: false
      referencedRelation: "staff_trip"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "planned_shift_timetable_trip_operator_id_trip_id_fkey"
      columns: ["operator_id","trip_id"]
isOneToOne: false
      referencedRelation: "trip"
      referencedColumns: ["operator_id","id"]
    }
                  ]
                },"planned_shift_trip": {
                  Row: {
                    "operator_id": string,"plan_vehicle_id": string | null,"planned_shift_id": string,"trip_instance_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "operator_id": string,"plan_vehicle_id"?: string | null,"planned_shift_id": string,"trip_instance_id": string
                  }
                  Update: {
                    "operator_id"?: string,"plan_vehicle_id"?: string | null,"planned_shift_id"?: string,"trip_instance_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "planned_shift_trip_operator_id_planned_shift_id_fkey"
      columns: ["operator_id","planned_shift_id"]
isOneToOne: false
      referencedRelation: "planned_shift"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "planned_shift_trip_operator_id_trip_instance_id_fkey"
      columns: ["operator_id","trip_instance_id"]
isOneToOne: false
      referencedRelation: "staff_trip_instance"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "planned_shift_trip_operator_id_trip_instance_id_fkey"
      columns: ["operator_id","trip_instance_id"]
isOneToOne: false
      referencedRelation: "trip_instance"
      referencedColumns: ["operator_id","id"]
    }
                  ]
                },"post": {
                  Row: {
                    "audience_id": string | null,"body": NonNullable<Json>,"category": Database["public"]['Enums']["post_category"],"created_at": string,"created_by": string | null,"expires_at": string | null,"id": string,"operator_id": string,"published_at": string | null,"route_id": string | null,"send_push": boolean,"title": NonNullable<Json>,"trip_instance_id": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "audience_id"?: string | null,"body": NonNullable<Json>,"category"?: Database["public"]['Enums']["post_category"],"created_at"?: string,"created_by"?: string | null,"expires_at"?: string | null,"id"?: string,"operator_id": string,"published_at"?: string | null,"route_id"?: string | null,"send_push"?: boolean,"title": NonNullable<Json>,"trip_instance_id"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "audience_id"?: string | null,"body"?: NonNullable<Json>,"category"?: Database["public"]['Enums']["post_category"],"created_at"?: string,"created_by"?: string | null,"expires_at"?: string | null,"id"?: string,"operator_id"?: string,"published_at"?: string | null,"route_id"?: string | null,"send_push"?: boolean,"title"?: NonNullable<Json>,"trip_instance_id"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "post_operator_id_audience_id_fkey"
      columns: ["operator_id","audience_id"]
isOneToOne: false
      referencedRelation: "audience"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "post_operator_id_fkey"
      columns: ["operator_id"]
isOneToOne: false
      referencedRelation: "operator"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "post_operator_id_route_id_fkey"
      columns: ["operator_id","route_id"]
isOneToOne: false
      referencedRelation: "route"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "post_trip_instance_fkey"
      columns: ["operator_id","trip_instance_id"]
isOneToOne: false
      referencedRelation: "staff_trip_instance"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "post_trip_instance_fkey"
      columns: ["operator_id","trip_instance_id"]
isOneToOne: false
      referencedRelation: "trip_instance"
      referencedColumns: ["operator_id","id"]
    }
                  ]
                },"post_delivery": {
                  Row: {
                    "attempted_at": string | null,"created_at": string,"device_id": string,"not_before": string | null,"post_id": string,"result": string,"sent_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "attempted_at"?: string | null,"created_at"?: string,"device_id": string,"not_before"?: string | null,"post_id": string,"result"?: string,"sent_at"?: string | null
                  }
                  Update: {
                    "attempted_at"?: string | null,"created_at"?: string,"device_id"?: string,"not_before"?: string | null,"post_id"?: string,"result"?: string,"sent_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "post_delivery_device_id_fkey"
      columns: ["device_id"]
isOneToOne: false
      referencedRelation: "device"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "post_delivery_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "post"
      referencedColumns: ["id"]
    }
                  ]
                },"post_push": {
                  Row: {
                    "claimed_at": string,"post_id": string,"recipients": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "claimed_at"?: string,"post_id": string,"recipients"?: number | null
                  }
                  Update: {
                    "claimed_at"?: string,"post_id"?: string,"recipients"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "post_push_post_id_fkey"
      columns: ["post_id"]
isOneToOne: true
      referencedRelation: "post"
      referencedColumns: ["id"]
    }
                  ]
                },"print_sheet": {
                  Row: {
                    "code": string,"created_at": string,"created_by": string | null,"id": string,"label": string | null,"operator_id": string,"route_id": string | null,"stop_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "code"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"label"?: string | null,"operator_id": string,"route_id"?: string | null,"stop_id"?: string | null
                  }
                  Update: {
                    "code"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"label"?: string | null,"operator_id"?: string,"route_id"?: string | null,"stop_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "print_sheet_code_fkey"
      columns: ["code"]
isOneToOne: false
      referencedRelation: "public_code"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "print_sheet_operator_id_fkey"
      columns: ["operator_id"]
isOneToOne: false
      referencedRelation: "operator"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "print_sheet_operator_id_route_id_fkey"
      columns: ["operator_id","route_id"]
isOneToOne: false
      referencedRelation: "route"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "print_sheet_operator_id_stop_id_fkey"
      columns: ["operator_id","stop_id"]
isOneToOne: false
      referencedRelation: "stop"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "print_sheet_operator_id_stop_id_fkey"
      columns: ["operator_id","stop_id"]
isOneToOne: false
      referencedRelation: "stop_location"
      referencedColumns: ["operator_id","id"]
    }
                  ]
                },"print_sheet_scan": {
                  Row: {
                    "day": string,"operator_id": string,"scans": number,"sheet_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "day": string,"operator_id": string,"scans"?: number,"sheet_id": string
                  }
                  Update: {
                    "day"?: string,"operator_id"?: string,"scans"?: number,"sheet_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "print_sheet_scan_operator_id_fkey"
      columns: ["operator_id"]
isOneToOne: false
      referencedRelation: "operator"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "print_sheet_scan_sheet_id_fkey"
      columns: ["sheet_id"]
isOneToOne: false
      referencedRelation: "print_sheet"
      referencedColumns: ["id"]
    }
                  ]
                },"public_code": {
                  Row: {
                    "code": string,"created_at": string,"feed_key": string | null,"gone_at": string | null,"kind": string,"next_ref": string | null,"operator_id": string | null,"ref": string | null,"revoked_at": string | null,"route_id": string | null,"stop_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"created_at"?: string,"feed_key"?: string | null,"gone_at"?: string | null,"kind": string,"next_ref"?: string | null,"operator_id"?: string | null,"ref"?: string | null,"revoked_at"?: string | null,"route_id"?: string | null,"stop_id"?: string | null
                  }
                  Update: {
                    "code"?: string,"created_at"?: string,"feed_key"?: string | null,"gone_at"?: string | null,"kind"?: string,"next_ref"?: string | null,"operator_id"?: string | null,"ref"?: string | null,"revoked_at"?: string | null,"route_id"?: string | null,"stop_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "public_code_route_id_fkey"
      columns: ["route_id"]
isOneToOne: false
      referencedRelation: "route"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "public_code_stop_id_fkey"
      columns: ["stop_id"]
isOneToOne: false
      referencedRelation: "stop"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "public_code_stop_id_fkey"
      columns: ["stop_id"]
isOneToOne: false
      referencedRelation: "stop_location"
      referencedColumns: ["id"]
    }
                  ]
                },"public_route_member": {
                  Row: {
                    "device_id": string,"feed_key": string | null,"joined_at": string,"operator_id": string,"route_id": string | null,"route_ref": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "device_id": string,"feed_key"?: string | null,"joined_at"?: string,"operator_id": string,"route_id"?: string | null,"route_ref"?: string | null
                  }
                  Update: {
                    "device_id"?: string,"feed_key"?: string | null,"joined_at"?: string,"operator_id"?: string,"route_id"?: string | null,"route_ref"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "public_route_member_device_id_fkey"
      columns: ["device_id"]
isOneToOne: false
      referencedRelation: "device"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "public_route_member_operator_id_route_id_fkey"
      columns: ["operator_id","route_id"]
isOneToOne: false
      referencedRelation: "route"
      referencedColumns: ["operator_id","id"]
    }
                  ]
                },"readable_link": {
                  Row: {
                    "enabled": boolean,"name": string | null,"operator_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "enabled"?: boolean,"name"?: string | null,"operator_id": string,"updated_at"?: string
                  }
                  Update: {
                    "enabled"?: boolean,"name"?: string | null,"operator_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "readable_link_name_fkey"
      columns: ["name"]
isOneToOne: false
      referencedRelation: "readable_link_name"
      referencedColumns: ["name"]
    },{
      foreignKeyName: "readable_link_operator_id_fkey"
      columns: ["operator_id"]
isOneToOne: true
      referencedRelation: "operator"
      referencedColumns: ["id"]
    }
                  ]
                },"readable_link_name": {
                  Row: {
                    "created_at": string,"name": string,"operator_id": string | null,"reviewed_at": string | null,"state": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"name": string,"operator_id"?: string | null,"reviewed_at"?: string | null,"state"?: string
                  }
                  Update: {
                    "created_at"?: string,"name"?: string,"operator_id"?: string | null,"reviewed_at"?: string | null,"state"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "readable_link_name_operator_id_fkey"
      columns: ["operator_id"]
isOneToOne: false
      referencedRelation: "operator"
      referencedColumns: ["id"]
    }
                  ]
                },"recent_position": {
                  Row: {
                    "accuracy_m": number | null,"device_id": string,"fix_time": string,"heading": number | null,"location": unknown,"operator_id": string,"phase": string,"received_at": string,"shift_id": string | null,"speed_kmh": number | null,"trip_instance_id": string | null,"vehicle_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accuracy_m"?: number | null,"device_id": string,"fix_time": string,"heading"?: number | null,"location": unknown,"operator_id": string,"phase": string,"received_at"?: string,"shift_id"?: string | null,"speed_kmh"?: number | null,"trip_instance_id"?: string | null,"vehicle_id": string
                  }
                  Update: {
                    "accuracy_m"?: number | null,"device_id"?: string,"fix_time"?: string,"heading"?: number | null,"location"?: unknown,"operator_id"?: string,"phase"?: string,"received_at"?: string,"shift_id"?: string | null,"speed_kmh"?: number | null,"trip_instance_id"?: string | null,"vehicle_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "recent_position_operator_id_shift_id_fkey"
      columns: ["operator_id","shift_id"]
isOneToOne: false
      referencedRelation: "shift"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "recent_position_operator_id_trip_instance_id_fkey"
      columns: ["operator_id","trip_instance_id"]
isOneToOne: false
      referencedRelation: "staff_trip_instance"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "recent_position_operator_id_trip_instance_id_fkey"
      columns: ["operator_id","trip_instance_id"]
isOneToOne: false
      referencedRelation: "trip_instance"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "recent_position_operator_id_vehicle_id_fkey"
      columns: ["operator_id","vehicle_id"]
isOneToOne: false
      referencedRelation: "vehicle"
      referencedColumns: ["operator_id","id"]
    }
                  ]
                },"route": {
                  Row: {
                    "active": boolean,"color": string | null,"created_at": string,"fare_kind": string | null,"fare_yen": number | null,"gtfs_id": string | null,"hide_from_search": boolean,"id": string,"name": NonNullable<Json>,"operator_id": string,"route_type": number,"short_name": string | null,"slug": string,"sort_order": number,"text_color": string | null,"updated_at": string,"visibility": Database["public"]['Enums']["route_visibility"] | null
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"color"?: string | null,"created_at"?: string,"fare_kind"?: string | null,"fare_yen"?: number | null,"gtfs_id"?: string | null,"hide_from_search"?: boolean,"id"?: string,"name": NonNullable<Json>,"operator_id": string,"route_type"?: number,"short_name"?: string | null,"slug"?: string,"sort_order"?: number,"text_color"?: string | null,"updated_at"?: string,"visibility"?: Database["public"]['Enums']["route_visibility"] | null
                  }
                  Update: {
                    "active"?: boolean,"color"?: string | null,"created_at"?: string,"fare_kind"?: string | null,"fare_yen"?: number | null,"gtfs_id"?: string | null,"hide_from_search"?: boolean,"id"?: string,"name"?: NonNullable<Json>,"operator_id"?: string,"route_type"?: number,"short_name"?: string | null,"slug"?: string,"sort_order"?: number,"text_color"?: string | null,"updated_at"?: string,"visibility"?: Database["public"]['Enums']["route_visibility"] | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "route_operator_id_fkey"
      columns: ["operator_id"]
isOneToOne: false
      referencedRelation: "operator"
      referencedColumns: ["id"]
    }
                  ]
                },"route_recording": {
                  Row: {
                    "created_at": string,"created_by": string | null,"decided_at": string | null,"decided_by": string | null,"id": string,"operator_id": string,"pattern_id": string,"shape_id": string | null,"status": Database["public"]['Enums']["route_recording_status"],"trip_instance_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"decided_at"?: string | null,"decided_by"?: string | null,"id"?: string,"operator_id": string,"pattern_id": string,"shape_id"?: string | null,"status"?: Database["public"]['Enums']["route_recording_status"],"trip_instance_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"decided_at"?: string | null,"decided_by"?: string | null,"id"?: string,"operator_id"?: string,"pattern_id"?: string,"shape_id"?: string | null,"status"?: Database["public"]['Enums']["route_recording_status"],"trip_instance_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "route_recording_operator_id_pattern_id_fkey"
      columns: ["operator_id","pattern_id"]
isOneToOne: false
      referencedRelation: "trip_pattern"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "route_recording_operator_id_shape_id_fkey"
      columns: ["operator_id","shape_id"]
isOneToOne: false
      referencedRelation: "shape"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "route_recording_operator_id_trip_instance_id_fkey"
      columns: ["operator_id","trip_instance_id"]
isOneToOne: false
      referencedRelation: "staff_trip_instance"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "route_recording_operator_id_trip_instance_id_fkey"
      columns: ["operator_id","trip_instance_id"]
isOneToOne: false
      referencedRelation: "trip_instance"
      referencedColumns: ["operator_id","id"]
    }
                  ]
                },"route_slug_history": {
                  Row: {
                    "operator_id": string,"retired_at": string,"route_id": string,"slug": string
                  }
                  ComputedFields: never
                  Insert: {
                    "operator_id": string,"retired_at"?: string,"route_id": string,"slug": string
                  }
                  Update: {
                    "operator_id"?: string,"retired_at"?: string,"route_id"?: string,"slug"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "route_slug_history_operator_id_route_id_fkey"
      columns: ["operator_id","route_id"]
isOneToOne: false
      referencedRelation: "route"
      referencedColumns: ["operator_id","id"]
    }
                  ]
                },"service_calendar": {
                  Row: {
                    "created_at": string,"end_date": string,"gtfs_id": string | null,"id": string,"name": string,"operator_id": string,"run_on_national_holidays": boolean,"skip_national_holidays": boolean,"start_date": string,"updated_at": string,"weekdays": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"end_date": string,"gtfs_id"?: string | null,"id"?: string,"name": string,"operator_id": string,"run_on_national_holidays"?: boolean,"skip_national_holidays"?: boolean,"start_date": string,"updated_at"?: string,"weekdays": number
                  }
                  Update: {
                    "created_at"?: string,"end_date"?: string,"gtfs_id"?: string | null,"id"?: string,"name"?: string,"operator_id"?: string,"run_on_national_holidays"?: boolean,"skip_national_holidays"?: boolean,"start_date"?: string,"updated_at"?: string,"weekdays"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "service_calendar_operator_id_fkey"
      columns: ["operator_id"]
isOneToOne: false
      referencedRelation: "operator"
      referencedColumns: ["id"]
    }
                  ]
                },"shape": {
                  Row: {
                    "created_at": string,"geom": unknown,"gtfs_id": string | null,"id": string,"operator_id": string,"source": Database["public"]['Enums']["shape_source"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"geom": unknown,"gtfs_id"?: string | null,"id"?: string,"operator_id": string,"source": Database["public"]['Enums']["shape_source"],"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"geom"?: unknown,"gtfs_id"?: string | null,"id"?: string,"operator_id"?: string,"source"?: Database["public"]['Enums']["shape_source"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "shape_operator_id_fkey"
      columns: ["operator_id"]
isOneToOne: false
      referencedRelation: "operator"
      referencedColumns: ["id"]
    }
                  ]
                },"shared_phone": {
                  Row: {
                    "created_at": string,"created_by": string | null,"id": string,"last_used_at": string | null,"name": string,"operator_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"id": string,"last_used_at"?: string | null,"name": string,"operator_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"last_used_at"?: string | null,"name"?: string,"operator_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "shared_phone_operator_id_fkey"
      columns: ["operator_id"]
isOneToOne: false
      referencedRelation: "operator"
      referencedColumns: ["id"]
    }
                  ]
                },"shift": {
                  Row: {
                    "bus_screen": boolean,"created_at": string,"ended_at": string | null,"ended_by": string | null,"ended_how": Database["public"]['Enums']["shift_ended_how"] | null,"id": string,"operator_id": string,"planned_shift_id": string | null,"started_at": string,"started_by": string | null,"started_offline": boolean,"takeover_of": string | null,"tracking_device_id": string | null,"updated_at": string,"vehicle_id": string | null,"vehicle_name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "bus_screen"?: boolean,"created_at"?: string,"ended_at"?: string | null,"ended_by"?: string | null,"ended_how"?: Database["public"]['Enums']["shift_ended_how"] | null,"id"?: string,"operator_id": string,"planned_shift_id"?: string | null,"started_at"?: string,"started_by"?: string | null,"started_offline"?: boolean,"takeover_of"?: string | null,"tracking_device_id"?: string | null,"updated_at"?: string,"vehicle_id"?: string | null,"vehicle_name": string
                  }
                  Update: {
                    "bus_screen"?: boolean,"created_at"?: string,"ended_at"?: string | null,"ended_by"?: string | null,"ended_how"?: Database["public"]['Enums']["shift_ended_how"] | null,"id"?: string,"operator_id"?: string,"planned_shift_id"?: string | null,"started_at"?: string,"started_by"?: string | null,"started_offline"?: boolean,"takeover_of"?: string | null,"tracking_device_id"?: string | null,"updated_at"?: string,"vehicle_id"?: string | null,"vehicle_name"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "shift_operator_id_fkey"
      columns: ["operator_id"]
isOneToOne: false
      referencedRelation: "operator"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "shift_operator_id_planned_shift_id_fkey"
      columns: ["operator_id","planned_shift_id"]
isOneToOne: false
      referencedRelation: "planned_shift"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "shift_operator_id_takeover_of_fkey"
      columns: ["operator_id","takeover_of"]
isOneToOne: false
      referencedRelation: "shift"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "shift_operator_id_vehicle_id_fkey"
      columns: ["operator_id","vehicle_id"]
isOneToOne: false
      referencedRelation: "vehicle"
      referencedColumns: ["operator_id","id"]
    }
                  ]
                },"shift_check": {
                  Row: {
                    "checked_at": string,"checked_by": string | null,"operator_id": string,"result": NonNullable<Json>,"shift_id": string,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "checked_at"?: string,"checked_by"?: string | null,"operator_id": string,"result": NonNullable<Json>,"shift_id": string,"status": string
                  }
                  Update: {
                    "checked_at"?: string,"checked_by"?: string | null,"operator_id"?: string,"result"?: NonNullable<Json>,"shift_id"?: string,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "shift_check_operator_id_shift_id_fkey"
      columns: ["operator_id","shift_id"]
isOneToOne: false
      referencedRelation: "shift"
      referencedColumns: ["operator_id","id"]
    }
                  ]
                },"shift_crew": {
                  Row: {
                    "joined_at": string,"joined_by_code": boolean,"left_at": string | null,"left_early": boolean,"operator_id": string,"removed_at": string | null,"role": Database["public"]['Enums']["crew_role"],"shift_id": string,"tracking": boolean,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "joined_at"?: string,"joined_by_code"?: boolean,"left_at"?: string | null,"left_early"?: boolean,"operator_id": string,"removed_at"?: string | null,"role": Database["public"]['Enums']["crew_role"],"shift_id": string,"tracking"?: boolean,"user_id": string
                  }
                  Update: {
                    "joined_at"?: string,"joined_by_code"?: boolean,"left_at"?: string | null,"left_early"?: boolean,"operator_id"?: string,"removed_at"?: string | null,"role"?: Database["public"]['Enums']["crew_role"],"shift_id"?: string,"tracking"?: boolean,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "shift_crew_operator_id_shift_id_fkey"
      columns: ["operator_id","shift_id"]
isOneToOne: false
      referencedRelation: "shift"
      referencedColumns: ["operator_id","id"]
    }
                  ]
                },"shift_note": {
                  Row: {
                    "body": string,"created_at": string,"id": string,"operator_id": string,"shift_id": string,"user_id": string | null,"written_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"created_at"?: string,"id": string,"operator_id": string,"shift_id": string,"user_id"?: string | null,"written_at": string
                  }
                  Update: {
                    "body"?: string,"created_at"?: string,"id"?: string,"operator_id"?: string,"shift_id"?: string,"user_id"?: string | null,"written_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "shift_note_operator_id_shift_id_fkey"
      columns: ["operator_id","shift_id"]
isOneToOne: false
      referencedRelation: "shift"
      referencedColumns: ["operator_id","id"]
    }
                  ]
                },"shift_overlap": {
                  Row: {
                    "created_at": string,"id": string,"operator_id": string,"other_shift_id": string,"resolved_at": string | null,"resolved_by": string | null,"shift_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"operator_id": string,"other_shift_id": string,"resolved_at"?: string | null,"resolved_by"?: string | null,"shift_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"operator_id"?: string,"other_shift_id"?: string,"resolved_at"?: string | null,"resolved_by"?: string | null,"shift_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "shift_overlap_operator_id_other_shift_id_fkey"
      columns: ["operator_id","other_shift_id"]
isOneToOne: false
      referencedRelation: "shift"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "shift_overlap_operator_id_shift_id_fkey"
      columns: ["operator_id","shift_id"]
isOneToOne: false
      referencedRelation: "shift"
      referencedColumns: ["operator_id","id"]
    }
                  ]
                },"shift_vehicle_change": {
                  Row: {
                    "changed_at": string,"changed_by": string | null,"from_vehicle_id": string | null,"from_vehicle_name": string,"id": string,"operator_id": string,"shift_id": string,"takeover_of": string | null,"to_vehicle_id": string | null,"to_vehicle_name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "changed_at"?: string,"changed_by"?: string | null,"from_vehicle_id"?: string | null,"from_vehicle_name": string,"id"?: string,"operator_id": string,"shift_id": string,"takeover_of"?: string | null,"to_vehicle_id"?: string | null,"to_vehicle_name": string
                  }
                  Update: {
                    "changed_at"?: string,"changed_by"?: string | null,"from_vehicle_id"?: string | null,"from_vehicle_name"?: string,"id"?: string,"operator_id"?: string,"shift_id"?: string,"takeover_of"?: string | null,"to_vehicle_id"?: string | null,"to_vehicle_name"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "shift_vehicle_change_operator_id_from_vehicle_id_fkey"
      columns: ["operator_id","from_vehicle_id"]
isOneToOne: false
      referencedRelation: "vehicle"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "shift_vehicle_change_operator_id_shift_id_fkey"
      columns: ["operator_id","shift_id"]
isOneToOne: false
      referencedRelation: "shift"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "shift_vehicle_change_operator_id_takeover_of_fkey"
      columns: ["operator_id","takeover_of"]
isOneToOne: false
      referencedRelation: "shift"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "shift_vehicle_change_operator_id_to_vehicle_id_fkey"
      columns: ["operator_id","to_vehicle_id"]
isOneToOne: false
      referencedRelation: "vehicle"
      referencedColumns: ["operator_id","id"]
    }
                  ]
                },"staff_profile": {
                  Row: {
                    "display_name": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "display_name": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "display_name"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"staff_role": {
                  Row: {
                    "can_book": boolean,"created_at": string,"display_name": string | null,"operator_id": string,"role": Database["public"]['Enums']["staff_role_kind"],"seen_at": string | null,"self_signed_in_at": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "can_book"?: boolean,"created_at"?: string,"display_name"?: string | null,"operator_id": string,"role": Database["public"]['Enums']["staff_role_kind"],"seen_at"?: string | null,"self_signed_in_at"?: string | null,"user_id": string
                  }
                  Update: {
                    "can_book"?: boolean,"created_at"?: string,"display_name"?: string | null,"operator_id"?: string,"role"?: Database["public"]['Enums']["staff_role_kind"],"seen_at"?: string | null,"self_signed_in_at"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "staff_role_operator_id_fkey"
      columns: ["operator_id"]
isOneToOne: false
      referencedRelation: "operator"
      referencedColumns: ["id"]
    }
                  ]
                },"stop": {
                  Row: {
                    "created_at": string,"gtfs_id": string | null,"id": string,"location": unknown,"name": NonNullable<Json>,"notes": Json | null,"operator_id": string,"platform_code": string | null,"slug": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"gtfs_id"?: string | null,"id"?: string,"location": unknown,"name": NonNullable<Json>,"notes"?: Json | null,"operator_id": string,"platform_code"?: string | null,"slug"?: string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"gtfs_id"?: string | null,"id"?: string,"location"?: unknown,"name"?: NonNullable<Json>,"notes"?: Json | null,"operator_id"?: string,"platform_code"?: string | null,"slug"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "stop_operator_id_fkey"
      columns: ["operator_id"]
isOneToOne: false
      referencedRelation: "operator"
      referencedColumns: ["id"]
    }
                  ]
                },"stop_event": {
                  Row: {
                    "approaching_at": string | null,"arrived_at": string | null,"departed_at": string | null,"eta": string | null,"operator_id": string,"passed_at": string | null,"state": Database["public"]['Enums']["stop_event_state"],"stop_sequence": number,"trip_instance_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "approaching_at"?: string | null,"arrived_at"?: string | null,"departed_at"?: string | null,"eta"?: string | null,"operator_id": string,"passed_at"?: string | null,"state"?: Database["public"]['Enums']["stop_event_state"],"stop_sequence": number,"trip_instance_id": string,"updated_at"?: string
                  }
                  Update: {
                    "approaching_at"?: string | null,"arrived_at"?: string | null,"departed_at"?: string | null,"eta"?: string | null,"operator_id"?: string,"passed_at"?: string | null,"state"?: Database["public"]['Enums']["stop_event_state"],"stop_sequence"?: number,"trip_instance_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "stop_event_operator_id_trip_instance_id_fkey"
      columns: ["operator_id","trip_instance_id"]
isOneToOne: false
      referencedRelation: "staff_trip_instance"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "stop_event_operator_id_trip_instance_id_fkey"
      columns: ["operator_id","trip_instance_id"]
isOneToOne: false
      referencedRelation: "trip_instance"
      referencedColumns: ["operator_id","id"]
    }
                  ]
                },"stop_slug_history": {
                  Row: {
                    "operator_id": string,"retired_at": string,"slug": string,"stop_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "operator_id": string,"retired_at"?: string,"slug": string,"stop_id": string
                  }
                  Update: {
                    "operator_id"?: string,"retired_at"?: string,"slug"?: string,"stop_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "stop_slug_history_operator_id_stop_id_fkey"
      columns: ["operator_id","stop_id"]
isOneToOne: false
      referencedRelation: "stop"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "stop_slug_history_operator_id_stop_id_fkey"
      columns: ["operator_id","stop_id"]
isOneToOne: false
      referencedRelation: "stop_location"
      referencedColumns: ["operator_id","id"]
    }
                  ]
                },"subscription": {
                  Row: {
                    "audience_id": string | null,"created_at": string,"device_id": string,"feed_key": string | null,"id": string,"live_paused_at": string | null,"muted_until": string | null,"notify_passed": boolean,"on_date": string | null,"operator_id": string,"pause_push_requested_at": string | null,"schedule": Database["public"]['Enums']["follow_schedule"],"scope": Database["public"]['Enums']["follow_scope"],"stop_id": string | null,"stop_ref": string | null,"stop_sequence": number | null,"trigger": Database["public"]['Enums']["alert_trigger"],"trigger_value": number,"trip_id": string | null,"trip_instance_id": string | null,"trip_ref": string | null,"weekdays": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "audience_id"?: string | null,"created_at"?: string,"device_id": string,"feed_key"?: string | null,"id"?: string,"live_paused_at"?: string | null,"muted_until"?: string | null,"notify_passed"?: boolean,"on_date"?: string | null,"operator_id": string,"pause_push_requested_at"?: string | null,"schedule"?: Database["public"]['Enums']["follow_schedule"],"scope"?: Database["public"]['Enums']["follow_scope"],"stop_id"?: string | null,"stop_ref"?: string | null,"stop_sequence"?: number | null,"trigger"?: Database["public"]['Enums']["alert_trigger"],"trigger_value"?: number,"trip_id"?: string | null,"trip_instance_id"?: string | null,"trip_ref"?: string | null,"weekdays"?: number | null
                  }
                  Update: {
                    "audience_id"?: string | null,"created_at"?: string,"device_id"?: string,"feed_key"?: string | null,"id"?: string,"live_paused_at"?: string | null,"muted_until"?: string | null,"notify_passed"?: boolean,"on_date"?: string | null,"operator_id"?: string,"pause_push_requested_at"?: string | null,"schedule"?: Database["public"]['Enums']["follow_schedule"],"scope"?: Database["public"]['Enums']["follow_scope"],"stop_id"?: string | null,"stop_ref"?: string | null,"stop_sequence"?: number | null,"trigger"?: Database["public"]['Enums']["alert_trigger"],"trigger_value"?: number,"trip_id"?: string | null,"trip_instance_id"?: string | null,"trip_ref"?: string | null,"weekdays"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "subscription_audience_fkey"
      columns: ["operator_id","audience_id"]
isOneToOne: false
      referencedRelation: "audience"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "subscription_device_id_fkey"
      columns: ["device_id"]
isOneToOne: false
      referencedRelation: "device"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "subscription_operator_id_fkey"
      columns: ["operator_id"]
isOneToOne: false
      referencedRelation: "operator"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "subscription_operator_id_stop_id_fkey"
      columns: ["operator_id","stop_id"]
isOneToOne: false
      referencedRelation: "stop"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "subscription_operator_id_stop_id_fkey"
      columns: ["operator_id","stop_id"]
isOneToOne: false
      referencedRelation: "stop_location"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "subscription_operator_id_trip_id_fkey"
      columns: ["operator_id","trip_id"]
isOneToOne: false
      referencedRelation: "staff_trip"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "subscription_operator_id_trip_id_fkey"
      columns: ["operator_id","trip_id"]
isOneToOne: false
      referencedRelation: "trip"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "subscription_operator_id_trip_instance_id_stop_sequence_fkey"
      columns: ["operator_id","trip_instance_id","stop_sequence"]
isOneToOne: false
      referencedRelation: "trip_instance_stop"
      referencedColumns: ["operator_id","trip_instance_id","stop_sequence"]
    }
                  ]
                },"subscription_route": {
                  Row: {
                    "operator_id": string,"route_id": string | null,"route_ref": string | null,"subscription_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "operator_id": string,"route_id"?: string | null,"route_ref"?: string | null,"subscription_id": string
                  }
                  Update: {
                    "operator_id"?: string,"route_id"?: string | null,"route_ref"?: string | null,"subscription_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "subscription_route_operator_id_subscription_id_fkey"
      columns: ["operator_id","subscription_id"]
isOneToOne: false
      referencedRelation: "subscription"
      referencedColumns: ["operator_id","id"]
    }
                  ]
                },"support_access": {
                  Row: {
                    "ended_at": string | null,"ended_by": string | null,"granted_at": string,"granted_by": string | null,"id": string,"operator_id": string,"replaced": boolean,"valid_until": string
                  }
                  ComputedFields: never
                  Insert: {
                    "ended_at"?: string | null,"ended_by"?: string | null,"granted_at"?: string,"granted_by"?: string | null,"id"?: string,"operator_id": string,"replaced"?: boolean,"valid_until": string
                  }
                  Update: {
                    "ended_at"?: string | null,"ended_by"?: string | null,"granted_at"?: string,"granted_by"?: string | null,"id"?: string,"operator_id"?: string,"replaced"?: boolean,"valid_until"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "support_access_operator_id_fkey"
      columns: ["operator_id"]
isOneToOne: false
      referencedRelation: "operator"
      referencedColumns: ["id"]
    }
                  ]
                },"support_change": {
                  Row: {
                    "action": string,"changed_at": string,"columns": (string)[] | null,"id": number,"operator_id": string,"row_id": string | null,"table_name": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"changed_at"?: string,"columns"?: (string)[] | null,"id"?: never,"operator_id": string,"row_id"?: string | null,"table_name": string,"user_id"?: string | null
                  }
                  Update: {
                    "action"?: string,"changed_at"?: string,"columns"?: (string)[] | null,"id"?: never,"operator_id"?: string,"row_id"?: string | null,"table_name"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "support_change_operator_id_fkey"
      columns: ["operator_id"]
isOneToOne: false
      referencedRelation: "operator"
      referencedColumns: ["id"]
    }
                  ]
                },"tag": {
                  Row: {
                    "active": boolean,"created_at": string,"id": string,"operator_id": string,"passenger_ref_encrypted": string | null,"tag_uid": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"created_at"?: string,"id"?: string,"operator_id": string,"passenger_ref_encrypted"?: string | null,"tag_uid": string
                  }
                  Update: {
                    "active"?: boolean,"created_at"?: string,"id"?: string,"operator_id"?: string,"passenger_ref_encrypted"?: string | null,"tag_uid"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tag_operator_id_fkey"
      columns: ["operator_id"]
isOneToOne: false
      referencedRelation: "operator"
      referencedColumns: ["id"]
    }
                  ]
                },"timetable_draft": {
                  Row: {
                    "answers": NonNullable<Json>,"applied_at": string | null,"applied_by": string | null,"changes": Json | null,"closed_at": string | null,"closed_by": string | null,"content": NonNullable<Json>,"created_at": string,"created_by": string | null,"follows_moved_at": string | null,"id": string,"name": string | null,"operator_id": string,"route_ids": (string)[],"source": string,"status": string,"updated_at": string,"valid_from": string | null,"valid_until": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "answers"?: NonNullable<Json>,"applied_at"?: string | null,"applied_by"?: string | null,"changes"?: Json | null,"closed_at"?: string | null,"closed_by"?: string | null,"content": NonNullable<Json>,"created_at"?: string,"created_by"?: string | null,"follows_moved_at"?: string | null,"id"?: string,"name"?: string | null,"operator_id": string,"route_ids"?: (string)[],"source": string,"status"?: string,"updated_at"?: string,"valid_from"?: string | null,"valid_until"?: string | null
                  }
                  Update: {
                    "answers"?: NonNullable<Json>,"applied_at"?: string | null,"applied_by"?: string | null,"changes"?: Json | null,"closed_at"?: string | null,"closed_by"?: string | null,"content"?: NonNullable<Json>,"created_at"?: string,"created_by"?: string | null,"follows_moved_at"?: string | null,"id"?: string,"name"?: string | null,"operator_id"?: string,"route_ids"?: (string)[],"source"?: string,"status"?: string,"updated_at"?: string,"valid_from"?: string | null,"valid_until"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "timetable_draft_operator_id_fkey"
      columns: ["operator_id"]
isOneToOne: false
      referencedRelation: "operator"
      referencedColumns: ["id"]
    }
                  ]
                },"tracking_device": {
                  Row: {
                    "created_at": string,"device_id": string,"last_used_at": string,"operator_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"device_id": string,"last_used_at"?: string,"operator_id": string
                  }
                  Update: {
                    "created_at"?: string,"device_id"?: string,"last_used_at"?: string,"operator_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tracking_device_operator_id_fkey"
      columns: ["operator_id"]
isOneToOne: false
      referencedRelation: "operator"
      referencedColumns: ["id"]
    }
                  ]
                },"trip": {
                  Row: {
                    "created_at": string,"gtfs_id": string | null,"headsign": Json | null,"id": string,"operator_id": string,"pattern_id": string,"service_calendar_id": string,"start_time": number,"updated_at": string,"vehicle_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"gtfs_id"?: string | null,"headsign"?: Json | null,"id"?: string,"operator_id": string,"pattern_id": string,"service_calendar_id": string,"start_time": number,"updated_at"?: string,"vehicle_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"gtfs_id"?: string | null,"headsign"?: Json | null,"id"?: string,"operator_id"?: string,"pattern_id"?: string,"service_calendar_id"?: string,"start_time"?: number,"updated_at"?: string,"vehicle_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "trip_operator_id_fkey"
      columns: ["operator_id"]
isOneToOne: false
      referencedRelation: "operator"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "trip_operator_id_pattern_id_fkey"
      columns: ["operator_id","pattern_id"]
isOneToOne: false
      referencedRelation: "trip_pattern"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "trip_operator_id_service_calendar_id_fkey"
      columns: ["operator_id","service_calendar_id"]
isOneToOne: false
      referencedRelation: "service_calendar"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "trip_operator_id_vehicle_id_fkey"
      columns: ["operator_id","vehicle_id"]
isOneToOne: false
      referencedRelation: "vehicle"
      referencedColumns: ["operator_id","id"]
    }
                  ]
                },"trip_instance": {
                  Row: {
                    "created_at": string,"end_reason": Database["public"]['Enums']["trip_end_reason"] | null,"ended_at": string | null,"ended_by": string | null,"id": string,"kind": Database["public"]['Enums']["trip_instance_kind"],"last_confirmed_stop_sequence": number | null,"not_before": string | null,"off_route_since": string | null,"operator_id": string,"pattern_id": string | null,"planned_start": string | null,"progress_at": string | null,"progress_m": number,"route_id": string | null,"run": number,"service_date": string,"started_at": string | null,"started_by": Database["public"]['Enums']["trip_started_by"],"status": Database["public"]['Enums']["trip_instance_status"],"title": Json | null,"trip_id": string | null,"updated_at": string,"vehicle_id": string | null,"visible_until": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"end_reason"?: Database["public"]['Enums']["trip_end_reason"] | null,"ended_at"?: string | null,"ended_by"?: string | null,"id"?: string,"kind": Database["public"]['Enums']["trip_instance_kind"],"last_confirmed_stop_sequence"?: number | null,"not_before"?: string | null,"off_route_since"?: string | null,"operator_id": string,"pattern_id"?: string | null,"planned_start"?: string | null,"progress_at"?: string | null,"progress_m"?: number,"route_id"?: string | null,"run"?: number,"service_date": string,"started_at"?: string | null,"started_by"?: Database["public"]['Enums']["trip_started_by"],"status"?: Database["public"]['Enums']["trip_instance_status"],"title"?: Json | null,"trip_id"?: string | null,"updated_at"?: string,"vehicle_id"?: string | null,"visible_until"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"end_reason"?: Database["public"]['Enums']["trip_end_reason"] | null,"ended_at"?: string | null,"ended_by"?: string | null,"id"?: string,"kind"?: Database["public"]['Enums']["trip_instance_kind"],"last_confirmed_stop_sequence"?: number | null,"not_before"?: string | null,"off_route_since"?: string | null,"operator_id"?: string,"pattern_id"?: string | null,"planned_start"?: string | null,"progress_at"?: string | null,"progress_m"?: number,"route_id"?: string | null,"run"?: number,"service_date"?: string,"started_at"?: string | null,"started_by"?: Database["public"]['Enums']["trip_started_by"],"status"?: Database["public"]['Enums']["trip_instance_status"],"title"?: Json | null,"trip_id"?: string | null,"updated_at"?: string,"vehicle_id"?: string | null,"visible_until"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "trip_instance_operator_id_fkey"
      columns: ["operator_id"]
isOneToOne: false
      referencedRelation: "operator"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "trip_instance_operator_id_pattern_id_fkey"
      columns: ["operator_id","pattern_id"]
isOneToOne: false
      referencedRelation: "trip_pattern"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "trip_instance_operator_id_route_id_fkey"
      columns: ["operator_id","route_id"]
isOneToOne: false
      referencedRelation: "route"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "trip_instance_operator_id_trip_id_fkey"
      columns: ["operator_id","trip_id"]
isOneToOne: false
      referencedRelation: "staff_trip"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "trip_instance_operator_id_trip_id_fkey"
      columns: ["operator_id","trip_id"]
isOneToOne: false
      referencedRelation: "trip"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "trip_instance_operator_id_vehicle_id_fkey"
      columns: ["operator_id","vehicle_id"]
isOneToOne: false
      referencedRelation: "vehicle"
      referencedColumns: ["operator_id","id"]
    }
                  ]
                },"trip_instance_audience": {
                  Row: {
                    "audience_id": string,"can_see_map": boolean,"created_at": string,"operator_id": string,"trip_instance_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "audience_id": string,"can_see_map"?: boolean,"created_at"?: string,"operator_id": string,"trip_instance_id": string
                  }
                  Update: {
                    "audience_id"?: string,"can_see_map"?: boolean,"created_at"?: string,"operator_id"?: string,"trip_instance_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "trip_instance_audience_operator_id_audience_id_fkey"
      columns: ["operator_id","audience_id"]
isOneToOne: false
      referencedRelation: "audience"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "trip_instance_audience_operator_id_trip_instance_id_fkey"
      columns: ["operator_id","trip_instance_id"]
isOneToOne: false
      referencedRelation: "staff_trip_instance"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "trip_instance_audience_operator_id_trip_instance_id_fkey"
      columns: ["operator_id","trip_instance_id"]
isOneToOne: false
      referencedRelation: "trip_instance"
      referencedColumns: ["operator_id","id"]
    }
                  ]
                },"trip_instance_stop": {
                  Row: {
                    "any_order": boolean,"created_at": string,"operator_id": string,"planned_arrival": string | null,"planned_departure": string | null,"stop_id": string,"stop_sequence": number,"trip_instance_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "any_order"?: boolean,"created_at"?: string,"operator_id": string,"planned_arrival"?: string | null,"planned_departure"?: string | null,"stop_id": string,"stop_sequence": number,"trip_instance_id": string,"updated_at"?: string
                  }
                  Update: {
                    "any_order"?: boolean,"created_at"?: string,"operator_id"?: string,"planned_arrival"?: string | null,"planned_departure"?: string | null,"stop_id"?: string,"stop_sequence"?: number,"trip_instance_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "trip_instance_stop_operator_id_stop_id_fkey"
      columns: ["operator_id","stop_id"]
isOneToOne: false
      referencedRelation: "stop"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "trip_instance_stop_operator_id_stop_id_fkey"
      columns: ["operator_id","stop_id"]
isOneToOne: false
      referencedRelation: "stop_location"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "trip_instance_stop_operator_id_trip_instance_id_fkey"
      columns: ["operator_id","trip_instance_id"]
isOneToOne: false
      referencedRelation: "staff_trip_instance"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "trip_instance_stop_operator_id_trip_instance_id_fkey"
      columns: ["operator_id","trip_instance_id"]
isOneToOne: false
      referencedRelation: "trip_instance"
      referencedColumns: ["operator_id","id"]
    }
                  ]
                },"trip_pattern": {
                  Row: {
                    "archived_at": string | null,"created_at": string,"direction": number | null,"id": string,"import_key": string | null,"name": string,"operator_id": string,"route_id": string,"shape_id": string | null,"updated_at": string,"valid_from": string | null,"valid_until": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"created_at"?: string,"direction"?: number | null,"id"?: string,"import_key"?: string | null,"name": string,"operator_id": string,"route_id": string,"shape_id"?: string | null,"updated_at"?: string,"valid_from"?: string | null,"valid_until"?: string | null
                  }
                  Update: {
                    "archived_at"?: string | null,"created_at"?: string,"direction"?: number | null,"id"?: string,"import_key"?: string | null,"name"?: string,"operator_id"?: string,"route_id"?: string,"shape_id"?: string | null,"updated_at"?: string,"valid_from"?: string | null,"valid_until"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "trip_pattern_operator_id_fkey"
      columns: ["operator_id"]
isOneToOne: false
      referencedRelation: "operator"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "trip_pattern_operator_id_route_id_fkey"
      columns: ["operator_id","route_id"]
isOneToOne: false
      referencedRelation: "route"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "trip_pattern_operator_id_shape_id_fkey"
      columns: ["operator_id","shape_id"]
isOneToOne: false
      referencedRelation: "shape"
      referencedColumns: ["operator_id","id"]
    }
                  ]
                },"trip_track": {
                  Row: {
                    "built_at": string,"created_at": string,"ended_at": string,"id": string,"kind": Database["public"]['Enums']["trip_instance_kind"],"operator_id": string,"pattern_id": string | null,"position_count": number,"route_id": string | null,"service_date": string,"shift_id": string | null,"started_at": string,"status": Database["public"]['Enums']["trip_instance_status"],"stops": NonNullable<Json>,"title": Json | null,"track": unknown,"trip_instance_id": string | null,"vehicle_id": string | null,"vehicle_name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "built_at"?: string,"created_at"?: string,"ended_at": string,"id"?: string,"kind": Database["public"]['Enums']["trip_instance_kind"],"operator_id": string,"pattern_id"?: string | null,"position_count": number,"route_id"?: string | null,"service_date": string,"shift_id"?: string | null,"started_at": string,"status": Database["public"]['Enums']["trip_instance_status"],"stops"?: NonNullable<Json>,"title"?: Json | null,"track"?: unknown,"trip_instance_id"?: string | null,"vehicle_id"?: string | null,"vehicle_name": string
                  }
                  Update: {
                    "built_at"?: string,"created_at"?: string,"ended_at"?: string,"id"?: string,"kind"?: Database["public"]['Enums']["trip_instance_kind"],"operator_id"?: string,"pattern_id"?: string | null,"position_count"?: number,"route_id"?: string | null,"service_date"?: string,"shift_id"?: string | null,"started_at"?: string,"status"?: Database["public"]['Enums']["trip_instance_status"],"stops"?: NonNullable<Json>,"title"?: Json | null,"track"?: unknown,"trip_instance_id"?: string | null,"vehicle_id"?: string | null,"vehicle_name"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "trip_track_operator_id_fkey"
      columns: ["operator_id"]
isOneToOne: false
      referencedRelation: "operator"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "trip_track_operator_id_pattern_id_fkey"
      columns: ["operator_id","pattern_id"]
isOneToOne: false
      referencedRelation: "trip_pattern"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "trip_track_operator_id_route_id_fkey"
      columns: ["operator_id","route_id"]
isOneToOne: false
      referencedRelation: "route"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "trip_track_operator_id_shift_id_fkey"
      columns: ["operator_id","shift_id"]
isOneToOne: false
      referencedRelation: "shift"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "trip_track_operator_id_trip_instance_id_fkey"
      columns: ["operator_id","trip_instance_id"]
isOneToOne: false
      referencedRelation: "staff_trip_instance"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "trip_track_operator_id_trip_instance_id_fkey"
      columns: ["operator_id","trip_instance_id"]
isOneToOne: false
      referencedRelation: "trip_instance"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "trip_track_operator_id_vehicle_id_fkey"
      columns: ["operator_id","vehicle_id"]
isOneToOne: false
      referencedRelation: "vehicle"
      referencedColumns: ["operator_id","id"]
    }
                  ]
                },"vehicle": {
                  Row: {
                    "active": boolean,"capacity": number | null,"created_at": string,"id": string,"name": string,"operator_id": string,"sign_in_required": boolean,"traccar_device_id": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"capacity"?: number | null,"created_at"?: string,"id"?: string,"name": string,"operator_id": string,"sign_in_required"?: boolean,"traccar_device_id"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"capacity"?: number | null,"created_at"?: string,"id"?: string,"name"?: string,"operator_id"?: string,"sign_in_required"?: boolean,"traccar_device_id"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "vehicle_operator_id_fkey"
      columns: ["operator_id"]
isOneToOne: false
      referencedRelation: "operator"
      referencedColumns: ["id"]
    }
                  ]
                },"vehicle_booking": {
                  Row: {
                    "cancelled_at": string | null,"cancelled_by": string | null,"contact": string | null,"created_at": string,"created_by": string | null,"driver_id": string | null,"during": unknown,"ends_at": string,"id": string,"kind": Database["public"]['Enums']["vehicle_booking_kind"],"log_fuel_litres": number | null,"log_km": number | null,"log_notes": string | null,"logged_at": string | null,"logged_by": string | null,"operator_id": string,"purpose": string,"starts_at": string,"updated_at": string,"vehicle_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cancelled_at"?: string | null,"cancelled_by"?: string | null,"contact"?: string | null,"created_at"?: string,"created_by"?: string | null,"driver_id"?: string | null,"during"?: never,"ends_at": string,"id"?: string,"kind"?: Database["public"]['Enums']["vehicle_booking_kind"],"log_fuel_litres"?: number | null,"log_km"?: number | null,"log_notes"?: string | null,"logged_at"?: string | null,"logged_by"?: string | null,"operator_id": string,"purpose": string,"starts_at": string,"updated_at"?: string,"vehicle_id": string
                  }
                  Update: {
                    "cancelled_at"?: string | null,"cancelled_by"?: string | null,"contact"?: string | null,"created_at"?: string,"created_by"?: string | null,"driver_id"?: string | null,"during"?: never,"ends_at"?: string,"id"?: string,"kind"?: Database["public"]['Enums']["vehicle_booking_kind"],"log_fuel_litres"?: number | null,"log_km"?: number | null,"log_notes"?: string | null,"logged_at"?: string | null,"logged_by"?: string | null,"operator_id"?: string,"purpose"?: string,"starts_at"?: string,"updated_at"?: string,"vehicle_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "vehicle_booking_operator_id_driver_id_fkey"
      columns: ["operator_id","driver_id"]
isOneToOne: false
      referencedRelation: "staff_role"
      referencedColumns: ["operator_id","user_id"]
    },{
      foreignKeyName: "vehicle_booking_operator_id_fkey"
      columns: ["operator_id"]
isOneToOne: false
      referencedRelation: "operator"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "vehicle_booking_operator_id_vehicle_id_fkey"
      columns: ["operator_id","vehicle_id"]
isOneToOne: false
      referencedRelation: "vehicle"
      referencedColumns: ["operator_id","id"]
    }
                  ]
                },"vehicle_credential": {
                  Row: {
                    "created_at": string,"id": string,"label": string | null,"last_used_at": string | null,"operator_id": string,"revoked_at": string | null,"token_hash": string,"vehicle_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"label"?: string | null,"last_used_at"?: string | null,"operator_id": string,"revoked_at"?: string | null,"token_hash": string,"vehicle_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"label"?: string | null,"last_used_at"?: string | null,"operator_id"?: string,"revoked_at"?: string | null,"token_hash"?: string,"vehicle_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "vehicle_credential_operator_id_vehicle_id_fkey"
      columns: ["operator_id","vehicle_id"]
isOneToOne: false
      referencedRelation: "vehicle"
      referencedColumns: ["operator_id","id"]
    }
                  ]
                },"vehicle_event": {
                  Row: {
                    "id": string,"occurred_at": string,"operator_id": string,"payload": NonNullable<Json>,"received_at": string,"type": Database["public"]['Enums']["vehicle_event_type"],"vehicle_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id": string,"occurred_at": string,"operator_id": string,"payload"?: NonNullable<Json>,"received_at"?: string,"type": Database["public"]['Enums']["vehicle_event_type"],"vehicle_id": string
                  }
                  Update: {
                    "id"?: string,"occurred_at"?: string,"operator_id"?: string,"payload"?: NonNullable<Json>,"received_at"?: string,"type"?: Database["public"]['Enums']["vehicle_event_type"],"vehicle_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "vehicle_event_operator_id_vehicle_id_fkey"
      columns: ["operator_id","vehicle_id"]
isOneToOne: false
      referencedRelation: "vehicle"
      referencedColumns: ["operator_id","id"]
    }
                  ]
                },"vehicle_pause": {
                  Row: {
                    "created_at": string,"created_by": string | null,"created_from_app": boolean,"id": string,"operator_id": string,"paused_from": string,"paused_until": string | null,"updated_at": string,"updated_by": string | null,"vehicle_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"created_from_app"?: boolean,"id"?: string,"operator_id": string,"paused_from": string,"paused_until"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"vehicle_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"created_from_app"?: boolean,"id"?: string,"operator_id"?: string,"paused_from"?: string,"paused_until"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"vehicle_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "vehicle_pause_operator_id_fkey"
      columns: ["operator_id"]
isOneToOne: false
      referencedRelation: "operator"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "vehicle_pause_operator_id_vehicle_id_fkey"
      columns: ["operator_id","vehicle_id"]
isOneToOne: false
      referencedRelation: "vehicle"
      referencedColumns: ["operator_id","id"]
    }
                  ]
                },"vehicle_state": {
                  Row: {
                    "accuracy_m": number | null,"at_stop_id": string | null,"heading": number | null,"last_trip_ended_at": string | null,"location": unknown,"operator_id": string,"phase": string,"recorded_at": string,"speed_kmh": number | null,"trip_instance_id": string | null,"updated_at": string,"vehicle_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accuracy_m"?: number | null,"at_stop_id"?: string | null,"heading"?: number | null,"last_trip_ended_at"?: string | null,"location"?: unknown,"operator_id": string,"phase": string,"recorded_at": string,"speed_kmh"?: number | null,"trip_instance_id"?: string | null,"updated_at"?: string,"vehicle_id": string
                  }
                  Update: {
                    "accuracy_m"?: number | null,"at_stop_id"?: string | null,"heading"?: number | null,"last_trip_ended_at"?: string | null,"location"?: unknown,"operator_id"?: string,"phase"?: string,"recorded_at"?: string,"speed_kmh"?: number | null,"trip_instance_id"?: string | null,"updated_at"?: string,"vehicle_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "vehicle_state_at_stop_fkey"
      columns: ["operator_id","at_stop_id"]
isOneToOne: false
      referencedRelation: "stop"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "vehicle_state_at_stop_fkey"
      columns: ["operator_id","at_stop_id"]
isOneToOne: false
      referencedRelation: "stop_location"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "vehicle_state_operator_id_trip_instance_id_fkey"
      columns: ["operator_id","trip_instance_id"]
isOneToOne: false
      referencedRelation: "staff_trip_instance"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "vehicle_state_operator_id_trip_instance_id_fkey"
      columns: ["operator_id","trip_instance_id"]
isOneToOne: false
      referencedRelation: "trip_instance"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "vehicle_state_operator_id_vehicle_id_fkey"
      columns: ["operator_id","vehicle_id"]
isOneToOne: false
      referencedRelation: "vehicle"
      referencedColumns: ["operator_id","id"]
    }
                  ]
                },"weekly_shift": {
                  Row: {
                    "created_at": string,"end_date": string | null,"end_time": number,"id": string,"note": string | null,"operator_id": string,"skip_national_holidays": boolean,"start_date": string | null,"start_time": number,"updated_at": string,"user_id": string | null,"vehicle_id": string | null,"weekdays": number,"with_trips": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"end_date"?: string | null,"end_time": number,"id"?: string,"note"?: string | null,"operator_id": string,"skip_national_holidays"?: boolean,"start_date"?: string | null,"start_time": number,"updated_at"?: string,"user_id"?: string | null,"vehicle_id"?: string | null,"weekdays": number,"with_trips"?: boolean
                  }
                  Update: {
                    "created_at"?: string,"end_date"?: string | null,"end_time"?: number,"id"?: string,"note"?: string | null,"operator_id"?: string,"skip_national_holidays"?: boolean,"start_date"?: string | null,"start_time"?: number,"updated_at"?: string,"user_id"?: string | null,"vehicle_id"?: string | null,"weekdays"?: number,"with_trips"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "weekly_shift_operator_id_fkey"
      columns: ["operator_id"]
isOneToOne: false
      referencedRelation: "operator"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "weekly_shift_operator_id_user_id_fkey"
      columns: ["operator_id","user_id"]
isOneToOne: false
      referencedRelation: "staff_role"
      referencedColumns: ["operator_id","user_id"]
    },{
      foreignKeyName: "weekly_shift_operator_id_vehicle_id_fkey"
      columns: ["operator_id","vehicle_id"]
isOneToOne: false
      referencedRelation: "vehicle"
      referencedColumns: ["operator_id","id"]
    }
                  ]
                },"weekly_shift_trip": {
                  Row: {
                    "operator_id": string,"trip_id": string,"weekly_shift_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "operator_id": string,"trip_id": string,"weekly_shift_id": string
                  }
                  Update: {
                    "operator_id"?: string,"trip_id"?: string,"weekly_shift_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "weekly_shift_trip_operator_id_trip_id_fkey"
      columns: ["operator_id","trip_id"]
isOneToOne: false
      referencedRelation: "staff_trip"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "weekly_shift_trip_operator_id_trip_id_fkey"
      columns: ["operator_id","trip_id"]
isOneToOne: false
      referencedRelation: "trip"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "weekly_shift_trip_operator_id_weekly_shift_id_fkey"
      columns: ["operator_id","weekly_shift_id"]
isOneToOne: false
      referencedRelation: "weekly_shift"
      referencedColumns: ["operator_id","id"]
    }
                  ]
                }
          }
          Views: {
            "shift_overlap_note": {
                  Row: {
                    "created_at": string,"driver_user_id": string | null,"ended_at": string | null,"id": string,"operator_id": string,"other_driver_user_id": string | null,"other_ended_at": string | null,"other_shift_id": string,"other_started_at": string,"overlap_from": string | null,"overlap_to": string | null,"shift_id": string,"started_at": string,"vehicle_id": string | null,"vehicle_name": string | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"staff_trip": {
                  Row: {
                    "created_at": string,"gtfs_id": string | null,"headsign": Json | null,"id": string,"operator_id": string,"pattern_id": string,"service_calendar_id": string,"start_time": number,"updated_at": string,"vehicle_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                           "created_at"?: string | null,"gtfs_id"?: string | null,"headsign"?: Json | null,"id"?: string | null,"operator_id"?: string | null,"pattern_id"?: string | null,"service_calendar_id"?: string | null,"start_time"?: number | null,"updated_at"?: string | null,"vehicle_id"?: string | null
                         }
                        Update: {
                           "created_at"?: string | null,"gtfs_id"?: string | null,"headsign"?: Json | null,"id"?: string | null,"operator_id"?: string | null,"pattern_id"?: string | null,"service_calendar_id"?: string | null,"start_time"?: number | null,"updated_at"?: string | null,"vehicle_id"?: string | null
                         }
                        Relationships: [
                    {
      foreignKeyName: "trip_operator_id_fkey"
      columns: ["operator_id"]
isOneToOne: false
      referencedRelation: "operator"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "trip_operator_id_pattern_id_fkey"
      columns: ["operator_id","pattern_id"]
isOneToOne: false
      referencedRelation: "trip_pattern"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "trip_operator_id_service_calendar_id_fkey"
      columns: ["operator_id","service_calendar_id"]
isOneToOne: false
      referencedRelation: "service_calendar"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "trip_operator_id_vehicle_id_fkey"
      columns: ["operator_id","vehicle_id"]
isOneToOne: false
      referencedRelation: "vehicle"
      referencedColumns: ["operator_id","id"]
    }
                  ]
                },"staff_trip_instance": {
                  Row: {
                    "created_at": string,"end_reason": Database["public"]['Enums']["trip_end_reason"] | null,"ended_at": string | null,"ended_by": string | null,"id": string,"kind": Database["public"]['Enums']["trip_instance_kind"],"last_confirmed_stop_sequence": number | null,"not_before": string | null,"off_route_since": string | null,"operator_id": string,"pattern_id": string | null,"planned_start": string | null,"progress_at": string | null,"progress_m": number,"route_id": string | null,"run": number,"service_date": string,"started_at": string | null,"started_by": Database["public"]['Enums']["trip_started_by"],"status": Database["public"]['Enums']["trip_instance_status"],"title": Json | null,"trip_id": string | null,"updated_at": string,"vehicle_id": string | null,"visible_until": string | null
                  }
                  ComputedFields: never
                  Insert: {
                           "created_at"?: string | null,"end_reason"?: Database["public"]['Enums']["trip_end_reason"] | null,"ended_at"?: string | null,"ended_by"?: string | null,"id"?: string | null,"kind"?: Database["public"]['Enums']["trip_instance_kind"] | null,"last_confirmed_stop_sequence"?: number | null,"not_before"?: string | null,"off_route_since"?: string | null,"operator_id"?: string | null,"pattern_id"?: string | null,"planned_start"?: string | null,"progress_at"?: string | null,"progress_m"?: number | null,"route_id"?: string | null,"run"?: number | null,"service_date"?: string | null,"started_at"?: string | null,"started_by"?: Database["public"]['Enums']["trip_started_by"] | null,"status"?: Database["public"]['Enums']["trip_instance_status"] | null,"title"?: Json | null,"trip_id"?: string | null,"updated_at"?: string | null,"vehicle_id"?: string | null,"visible_until"?: string | null
                         }
                        Update: {
                           "created_at"?: string | null,"end_reason"?: Database["public"]['Enums']["trip_end_reason"] | null,"ended_at"?: string | null,"ended_by"?: string | null,"id"?: string | null,"kind"?: Database["public"]['Enums']["trip_instance_kind"] | null,"last_confirmed_stop_sequence"?: number | null,"not_before"?: string | null,"off_route_since"?: string | null,"operator_id"?: string | null,"pattern_id"?: string | null,"planned_start"?: string | null,"progress_at"?: string | null,"progress_m"?: number | null,"route_id"?: string | null,"run"?: number | null,"service_date"?: string | null,"started_at"?: string | null,"started_by"?: Database["public"]['Enums']["trip_started_by"] | null,"status"?: Database["public"]['Enums']["trip_instance_status"] | null,"title"?: Json | null,"trip_id"?: string | null,"updated_at"?: string | null,"vehicle_id"?: string | null,"visible_until"?: string | null
                         }
                        Relationships: [
                    {
      foreignKeyName: "trip_instance_operator_id_fkey"
      columns: ["operator_id"]
isOneToOne: false
      referencedRelation: "operator"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "trip_instance_operator_id_pattern_id_fkey"
      columns: ["operator_id","pattern_id"]
isOneToOne: false
      referencedRelation: "trip_pattern"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "trip_instance_operator_id_route_id_fkey"
      columns: ["operator_id","route_id"]
isOneToOne: false
      referencedRelation: "route"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "trip_instance_operator_id_trip_id_fkey"
      columns: ["operator_id","trip_id"]
isOneToOne: false
      referencedRelation: "staff_trip"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "trip_instance_operator_id_trip_id_fkey"
      columns: ["operator_id","trip_id"]
isOneToOne: false
      referencedRelation: "trip"
      referencedColumns: ["operator_id","id"]
    },{
      foreignKeyName: "trip_instance_operator_id_vehicle_id_fkey"
      columns: ["operator_id","vehicle_id"]
isOneToOne: false
      referencedRelation: "vehicle"
      referencedColumns: ["operator_id","id"]
    }
                  ]
                },"stop_location": {
                  Row: {
                    "id": string,"location": unknown,"operator_id": string
                  }
                  ComputedFields: never
                  Insert: {
                           "id"?: string | null,"location"?: unknown,"operator_id"?: string | null
                         }
                        Update: {
                           "id"?: string | null,"location"?: unknown,"operator_id"?: string | null
                         }
                        Relationships: [
                    {
      foreignKeyName: "stop_operator_id_fkey"
      columns: ["operator_id"]
isOneToOne: false
      referencedRelation: "operator"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Functions: {
            "accept_route_recording":
{ Args: { "p_id": string,"p_version": string }; Returns: Json
                           },
"add_card_only_driver":
{ Args: { "p_by": string,"p_display_name": string,"p_operator_id": string,"p_user_id": string }; Returns: undefined
                           },
"add_shift_note":
{ Args: { "p_body": string,"p_id": string,"p_shift_id": string,"p_written_at"?: string }; Returns: Json
                           },
"add_staff_by_email":
{ Args: { "p_after_invite"?: boolean,"p_display_name"?: string,"p_email": string,"p_invited_by": string,"p_operator_id": string,"p_role": Database["public"]['Enums']["staff_role_kind"] }; Returns: string
                           },
"api_key_log":
{ Args: { "p_before"?: number,"p_key_id"?: string,"p_limit"?: number,"p_operator_id": string }; Returns: {
              "at": string,"by_name": string | null,"by_user_id": string | null,"changes": (string)[] | null,"id": number,"key_id": string,"key_name": string,"kind": string,"notice_id": string | null
            }[]
                           },
"api_key_usage":
{ Args: { "p_days"?: number,"p_operator_id": string }; Returns: {
              "day": string,"key_id": string,"requests": number
            }[]
                           },
"apply_timetable_draft":
{ Args: { "p_fingerprint": string,"p_id": string }; Returns: Json
                           },
"attach_bus_screen":
{ Args: { "p_created_by": string,"p_user_id": string,"p_vehicle_id": string }; Returns: Json
                           },
"bus_checklists":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"bus_end_shift":
{ Args: { "p_ended_at"?: string,"p_shift_id": string }; Returns: Json
                           },
"bus_end_trip_early":
{ Args: { "p_reason"?: Database["public"]['Enums']["trip_end_reason"],"p_trip_instance_id": string }; Returns: Json
                           },
"bus_record_shift_check":
{ Args: { "p_result": Json,"p_shift_id": string }; Returns: Json
                           },
"bus_screen_status":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"bus_shift":
{ Args: { "p_shift_id": string }; Returns: Json
                           },
"bus_shift_join_code":
{ Args: { "p_shift_id": string }; Returns: string
                           },
"bus_start_shift":
{ Args: { "p_client_id"?: string,"p_planned_shift_id"?: string,"p_started_at"?: string,"p_takeover"?: boolean,"p_user_id": string }; Returns: Json
                           },
"bus_submit_checklist":
{ Args: { "p_answers": Json,"p_checked_at"?: string,"p_checklist_id": string,"p_client_id"?: string,"p_shift_id"?: string,"p_trip_instance_id"?: string,"p_user_id": string }; Returns: Json
                           },
"bus_trips_today":
{ Args: { "p_user_id": string }; Returns: Json
                           },
"cancel_staff_card":
{ Args: { "p_operator_id": string,"p_user_id": string }; Returns: Json
                           },
"card_sign_in":
{ Args: { "p_card_secret": string,"p_keep_session"?: string,"p_new_pin"?: string,"p_phone_secret": string,"p_pin"?: string,"p_start_code"?: string }; Returns: Json
                           },
"catalog_changes":
{ Args: { "p_operator": string,"p_part": string,"p_since": number }; Returns: Json
                           },
"change_shift_vehicle":
{ Args: { "p_device_id"?: string,"p_shift_id": string,"p_takeover"?: boolean,"p_vehicle_id": string }; Returns: Json
                           },
"checklist_photos":
{ Args: { "p_record_id": string }; Returns: {
              "item_id": string,"path": string,"photo_id": string,"state": string
            }[]
                           },
"checklist_photos_to_delete":
{ Args: { "p_limit"?: number }; Returns: string[]
                           },
"checklist_prefill":
{ Args: { "p_checklist_id": string }; Returns: Json
                           },
"claim_bus_screen_code":
{ Args: { "p_code": string }; Returns: Json
                           },
"claim_signup_account":
{ Args: { "p_client"?: string }; Returns: undefined
                           },
"confirm_checklist_record":
{ Args: { "p_record_id": string }; Returns: Json
                           },
"create_alcohol_check_template":
{ Args: { "p_hours"?: number,"p_kind"?: string,"p_operator_id": string }; Returns: (string)[]
                           },
"create_api_key":
{ Args: { "p_all_routes": boolean,"p_expires_at"?: string,"p_name": string,"p_operator_id": string,"p_permissions"?: (string)[],"p_route_ids"?: (string)[] }; Returns: Json
                           },
"create_invite_code":
{ Args: { "p_audience_id": string,"p_expires_at"?: string,"p_label"?: string,"p_max_uses"?: number }; Returns: {
              "code": string,"invite_code_id": string
            }[]
                           },
"create_operator_for_signup":
{ Args: { "p_languages": (string)[],"p_name": string,"p_referral_code"?: string,"p_timezone": string,"p_user_id": string }; Returns: Json
                           },
"custom_access_token_hook":
{ Args: { "event": Json }; Returns: Json
                           },
"delete_my_device":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"delete_weekly_shift":
{ Args: { "p_id": string,"p_updated_at": string }; Returns: Json
                           },
"discard_route_recording":
{ Args: { "p_id": string }; Returns: undefined
                           },
"discard_timetable_draft":
{ Args: { "p_id": string }; Returns: undefined
                           },
"end_api_key":
{ Args: { "p_key_id": string }; Returns: boolean
                           },
"end_card_session":
{ Args: { "p_session_id": string }; Returns: undefined
                           },
"end_shift":
{ Args: { "p_ended_at"?: string,"p_shift_id": string }; Returns: Json
                           },
"end_support_access":
{ Args: { "p_operator_id": string }; Returns: number
                           },
"end_trip_early":
{ Args: { "p_only_planned"?: boolean,"p_reason"?: Database["public"]['Enums']["trip_end_reason"],"p_trip_instance_id": string }; Returns: Json
                           },
"end_vehicle_pause":
{ Args: { "p_last_day": string,"p_pause_id": string }; Returns: undefined
                           },
"follow_stop":
{ Args: { "p_audience_id"?: string,"p_id"?: string,"p_notify_passed"?: boolean,"p_on_date"?: string,"p_replaces"?: string,"p_route_ids"?: (string)[],"p_schedule"?: Database["public"]['Enums']["follow_schedule"],"p_scope"?: Database["public"]['Enums']["follow_scope"],"p_stop_id": string,"p_trigger"?: Database["public"]['Enums']["alert_trigger"],"p_trigger_value"?: number,"p_trip_id"?: string,"p_weekdays"?: number }; Returns: {
              "audience_id": string | null,
"created_at": string,
"device_id": string,
"feed_key": string | null,
"id": string,
"live_paused_at": string | null,
"muted_until": string | null,
"notify_passed": boolean,
"on_date": string | null,
"operator_id": string,
"pause_push_requested_at": string | null,
"schedule": Database["public"]['Enums']["follow_schedule"],
"scope": Database["public"]['Enums']["follow_scope"],
"stop_id": string | null,
"stop_ref": string | null,
"stop_sequence": number | null,
"trigger": Database["public"]['Enums']["alert_trigger"],
"trigger_value": number,
"trip_id": string | null,
"trip_instance_id": string | null,
"trip_ref": string | null,
"weekdays": number | null
            }
                          SetofOptions: {
        from: "*"
        to: "subscription"
        isOneToOne: true
        isSetofReturn: false
      } },
"follow_stop_ref":
{ Args: { "p_id"?: string,"p_notify_passed"?: boolean,"p_on_date"?: string,"p_replaces"?: string,"p_route_refs"?: (string)[],"p_schedule"?: Database["public"]['Enums']["follow_schedule"],"p_scope"?: Database["public"]['Enums']["follow_scope"],"p_stop_ref": string,"p_trigger"?: Database["public"]['Enums']["alert_trigger"],"p_trigger_value"?: number,"p_trip_ref"?: string,"p_weekdays"?: number }; Returns: {
              "audience_id": string | null,
"created_at": string,
"device_id": string,
"feed_key": string | null,
"id": string,
"live_paused_at": string | null,
"muted_until": string | null,
"notify_passed": boolean,
"on_date": string | null,
"operator_id": string,
"pause_push_requested_at": string | null,
"schedule": Database["public"]['Enums']["follow_schedule"],
"scope": Database["public"]['Enums']["follow_scope"],
"stop_id": string | null,
"stop_ref": string | null,
"stop_sequence": number | null,
"trigger": Database["public"]['Enums']["alert_trigger"],
"trigger_value": number,
"trip_id": string | null,
"trip_instance_id": string | null,
"trip_ref": string | null,
"weekdays": number | null
            }
                          SetofOptions: {
        from: "*"
        to: "subscription"
        isOneToOne: true
        isSetofReturn: false
      } },
"grant_support_access":
{ Args: { "p_days": number,"p_operator_id": string }; Returns: {
              "ended_at": string | null,
"ended_by": string | null,
"granted_at": string,
"granted_by": string | null,
"id": string,
"operator_id": string,
"replaced": boolean,
"valid_until": string
            }
                          SetofOptions: {
        from: "*"
        to: "support_access"
        isOneToOne: true
        isSetofReturn: false
      } },
"gtfs_export_preview":
{ Args: { "p_operator_id": string }; Returns: {
              "id": string,"kind": string
            }[]
                           },
"is_support_account":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"issue_bus_screen_code":
{ Args: { "p_vehicle_id": string }; Returns: Json
                           },
"issue_shared_phone_code":
{ Args: { "p_name": string,"p_operator_id": string }; Returns: Json
                           },
"issue_vehicle_phone_id":
{ Args: { "p_replace"?: boolean,"p_vehicle_id": string }; Returns: string
                           },
"join_public_route":
{ Args: { "p_route_id": string }; Returns: {
              "operator_id": string,"route_id": string,"status": string
            }[]
                           },
"join_public_route_ref":
{ Args: { "p_route_ref": string }; Returns: {
              "feed_key": string,"route_ref": string,"status": string
            }[]
                           },
"join_shift":
{ Args: { "p_code"?: string,"p_shift_id": string }; Returns: Json
                           },
"lend_card_only_address":
{ Args: { "p_card_id": string,"p_pin_version": string,"p_user_id": string }; Returns: string
                           },
"list_api_keys":
{ Args: { "p_operator_id": string }; Returns: {
              "all_routes": boolean,"created_at": string,"created_by": string | null,"created_by_name": string | null,"ended_at": string | null,"expires_at": string | null,"id": string,"last_used_on": string | null,"name": string,"permissions": (string)[],"prefix": string,"replaced_by": string | null,"route_ids": (string)[],"state": string,"updated_at": string
            }[]
                           },
"list_staff":
{ Args: { "p_operator_id": string }; Returns: {
              "added_at": string,"card_only": boolean,"display_name": string | null,"email": string | null,"is_me": boolean,"role": Database["public"]['Enums']["staff_role_kind"],"signed_in": boolean | null,"user_id": string
            }[]
                           },
"list_staff_cards":
{ Args: { "p_operator_id": string }; Returns: {
              "can_make": boolean,"card_number": string,"last_used_at": string,"made_at": string,"start_code_expires_at": string,"state": string,"user_id": string,"wait_until": string,"wrong_pins_30_days": number
            }[]
                           },
"log_vehicle_booking":
{ Args: { "p_booking_id": string,"p_fuel_litres": number,"p_km": number,"p_notes": string }; Returns: undefined
                           },
"make_staff_card":
{ Args: { "p_by": string,"p_operator_id": string,"p_user_id": string }; Returns: Json
                           },
"make_staff_card_start_code":
{ Args: { "p_by": string,"p_operator_id": string,"p_user_id": string }; Returns: Json
                           },
"mark_operator_seen":
{ Args: { "p_operator_id": string }; Returns: undefined
                           },
"mark_own_sign_in":
{ Args: { "p_operator_id": string }; Returns: boolean
                           },
"mark_plan_seen":
{ Args: { "p_change_ids": (string)[],"p_operator_id": string }; Returns: undefined
                           },
"may_add_card_only_driver":
{ Args: { "p_by": string,"p_display_name": string,"p_operator_id": string }; Returns: undefined
                           },
"my_planned_shifts":
{ Args: { "p_operator_id": string }; Returns: Json
                           },
"my_routes":
{ Args: Record<PropertyKey, never>; Returns: {
              "active": boolean,
"color": string | null,
"created_at": string,
"fare_kind": string | null,
"fare_yen": number | null,
"gtfs_id": string | null,
"hide_from_search": boolean,
"id": string,
"name": NonNullable<Json>,
"operator_id": string,
"route_type": number,
"short_name": string | null,
"slug": string,
"sort_order": number,
"text_color": string | null,
"updated_at": string,
"visibility": Database["public"]['Enums']["route_visibility"] | null
            }[]
                          SetofOptions: {
        from: "*"
        to: "route"
        isOneToOne: false
        isSetofReturn: true
      } },
"my_support_operators":
{ Args: Record<PropertyKey, never>; Returns: {
              "operator_id": string,"valid_until": string
            }[]
                           },
"operator_entitlements":
{ Args: { "p_operator_id": string }; Returns: Json
                           },
"operator_plan_usage":
{ Args: { "p_operator_id": string }; Returns: Json
                           },
"pause_vehicle":
{ Args: { "p_paused_from": string,"p_paused_until"?: string,"p_vehicle_id": string }; Returns: string
                           },
"preview_timetable_draft":
{ Args: { "p_id": string }; Returns: Json
                           },
"publish_post_now":
{ Args: { "p_post": string }; Returns: {
              "audience_id": string | null,
"body": NonNullable<Json>,
"category": Database["public"]['Enums']["post_category"],
"created_at": string,
"created_by": string | null,
"expires_at": string | null,
"id": string,
"operator_id": string,
"published_at": string | null,
"route_id": string | null,
"send_push": boolean,
"title": NonNullable<Json>,
"trip_instance_id": string | null,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "post"
        isOneToOne: true
        isSetofReturn: false
      } } |
{ Args: { "p_post": string,"p_updated_at": string }; Returns: {
              "audience_id": string | null,
"body": NonNullable<Json>,
"category": Database["public"]['Enums']["post_category"],
"created_at": string,
"created_by": string | null,
"expires_at": string | null,
"id": string,
"operator_id": string,
"published_at": string | null,
"route_id": string | null,
"send_push": boolean,
"title": NonNullable<Json>,
"trip_instance_id": string | null,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "post"
        isOneToOne: true
        isSetofReturn: false
      } },
"record_card_session":
{ Args: { "p_card_id": string,"p_phone_id": string,"p_pin_version": string,"p_session_id": string,"p_user_id": string }; Returns: boolean
                           },
"record_shift_check":
{ Args: { "p_result": Json,"p_shift_id": string }; Returns: Json
                           },
"redeem_invite_code":
{ Args: { "p_code": string }; Returns: {
              "audience_id": string,"operator_id": string,"status": string
            }[]
                           },
"register_crew_push":
{ Args: { "p_language"?: string,"p_operator_id": string,"p_token": string }; Returns: undefined
                           },
"register_shared_phone":
{ Args: { "p_code": string }; Returns: Json
                           },
"reissue_invite_code":
{ Args: { "p_invite_code_id": string }; Returns: {
              "code": string,"invite_code_id": string
            }[]
                           },
"remove_crew_push":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"remove_shared_phone":
{ Args: { "p_id": string }; Returns: Json
                           },
"remove_shift_assistant":
{ Args: { "p_shift_id": string,"p_user_id": string }; Returns: Json
                           },
"replace_api_key":
{ Args: { "p_end_old_now": boolean,"p_expires_at"?: string,"p_key_id": string }; Returns: Json
                           },
"resolve_public_code":
{ Args: { "p_code": string }; Returns: {
              "code": string,"id": string,"kind": string,"operator_id": string,"route_ids": (string)[]
            }[]
                           },
"resolve_public_code_ref":
{ Args: { "p_code": string }; Returns: {
              "code": string,"feed_key": string,"id": string,"kind": string,"operator_id": string,"ref": string,"route_refs": (string)[]
            }[]
                           },
"resolve_shift_overlap":
{ Args: { "p_id": string }; Returns: Json
                           },
"return_card_only_address":
{ Args: { "p_address": string,"p_user_id": string }; Returns: undefined
                           },
"revoke_bus_screen":
{ Args: { "p_vehicle_id": string }; Returns: Json
                           },
"revoke_invite_code":
{ Args: { "p_invite_code_id": string,"p_revoke_memberships"?: boolean }; Returns: number
                           },
"revoke_public_code":
{ Args: { "p_code": string }; Returns: string
                           },
"route_recording_line":
{ Args: { "p_id": string }; Returns: Json
                           },
"save_checklist":
{ Args: { "p_active": boolean,"p_id": string,"p_items": Json,"p_moment": Database["public"]['Enums']["checklist_moment"],"p_name": Json,"p_operator_id": string,"p_updated_at": string | null,"p_vehicle_ids"?: (string)[] }; Returns: Json
                           },
"save_live_trip":
{ Args: { "p_audiences"?: Json,"p_not_before"?: string,"p_operator_id"?: string,"p_pattern_id"?: string,"p_planned_start"?: string,"p_route_id"?: string,"p_service_date"?: string,"p_stops"?: Json,"p_title"?: Json,"p_trip_id"?: string,"p_vehicle_id"?: string,"p_visible_until"?: string }; Returns: Json
                           },
"save_pattern_stops":
{ Args: { "p_loaded_updated_at"?: string,"p_name": string,"p_pattern_id": string,"p_route_id": string,"p_stops": Json }; Returns: string
                           },
"save_weekly_shift":
{ Args: { "p_end_date"?: string,"p_end_time": number,"p_id"?: string,"p_note"?: string,"p_operator_id": string,"p_skip_national_holidays"?: boolean,"p_start_date"?: string,"p_start_time": number,"p_trip_ids"?: (string)[],"p_updated_at"?: string,"p_user_id"?: string,"p_vehicle_id"?: string,"p_weekdays": number }; Returns: Json
                           },
"send_late_message":
{ Args: { "p_id": string,"p_minutes": number,"p_reason": Database["public"]['Enums']["late_reason"],"p_trip_instance_id": string }; Returns: Json
                           },
"service_days":
{ Args: { "p_from": string,"p_operator_id"?: string,"p_to": string }; Returns: {
              "calendar_id": string,"national_holiday": Json,"operator_id": string,"service_date": string
            }[]
                           },
"set_crew_push_kinds":
{ Args: { "p_operator_id": string,"p_plan_changes"?: boolean,"p_shift_reminder"?: boolean }; Returns: undefined
                           },
"set_declared_buses":
{ Args: { "p_declared_buses": number,"p_operator_id": string }; Returns: undefined
                           },
"set_readable_links":
{ Args: { "p_enabled": boolean,"p_name"?: string,"p_operator_id": string }; Returns: string
                           },
"set_staff_display_name":
{ Args: { "p_display_name": string | null,"p_user_id": string }; Returns: string | null
                           },
"shift_assistants":
{ Args: { "p_shift_id": string }; Returns: {
              "name": string,"user_id": string
            }[]
                           },
"shift_join_code":
{ Args: { "p_shift_id": string }; Returns: string
                           },
"shifts_to_join":
{ Args: { "p_operator_id": string }; Returns: {
              "driver_name": string,"shift_id": string,"vehicle_name": string
            }[]
                           },
"signup_open":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"signup_unconfirmed_account":
{ Args: { "p_email": string }; Returns: string
                           },
"staff_card_log":
{ Args: { "p_before"?: number,"p_limit"?: number,"p_operator_id": string,"p_user_id"?: string }; Returns: {
              "at": string,"by_name": string,"by_support": boolean,"by_user_id": string,"card_number": string,"id": number,"kind": string,"phone_id": string,"phone_name": string,"reason": string,"user_id": string
            }[]
                           },
"start_route_recording":
{ Args: { "p_pattern_id": string,"p_service_date"?: string,"p_vehicle_id": string }; Returns: Json
                           },
"start_shift":
{ Args: { "p_client_id"?: string,"p_device_id"?: string,"p_planned_shift_id"?: string,"p_started_at"?: string,"p_takeover"?: boolean,"p_vehicle_id": string }; Returns: Json
                           },
"submit_checklist":
{ Args: { "p_answers": Json,"p_checked_at"?: string,"p_checklist_id": string,"p_client_id"?: string,"p_device_id"?: string,"p_shift_id"?: string,"p_trip_instance_id"?: string,"p_vehicle_id": string }; Returns: Json
                           },
"take_back_timetable_draft":
{ Args: { "p_id": string }; Returns: undefined
                           },
"tracking_shift_open":
{ Args: { "p_device_id": string }; Returns: boolean
                           },
"update_api_key":
{ Args: { "p_all_routes": boolean,"p_expires_at": string | null,"p_key_id": string,"p_name": string,"p_permissions": (string)[],"p_route_ids": (string)[],"p_updated_at": string }; Returns: string
                           },
"vehicle_month_usage":
{ Args: { "p_month": string,"p_operator_id": string }; Returns: {
              "active": boolean,"counts": boolean,"days_run": number,"days_run_while_paused": number,"paused_days": number,"vehicle_id": string,"vehicle_name": string
            }[]
                           },
"vehicle_trackers":
{ Args: { "p_operator_id": string }; Returns: {
              "is_bus_phone": boolean,"tracker_id": string,"vehicle_id": string
            }[]
                           },
"vehicle_trips_today":
{ Args: { "p_operator_id": string }; Returns: Json
                           },
"withdraw_late_message":
{ Args: { "p_id": string }; Returns: Json
                           }
          }
          Enums: {
            "alert_kind": "approaching"|"passed"|"delayed"|"cancelled","alert_trigger": "minutes"|"stops","boarding_event_kind": "boarded"|"alighted"|"on_board_at_trip_end","calendar_exception_type": "added"|"removed","checklist_item_kind": "yes_no"|"number"|"text"|"choice"|"photo","checklist_moment": "shift_start"|"shift_end"|"before_trip","crew_role": "driver"|"assistant","device_platform": "ios"|"android"|"web","follow_notice_kind": "ended"|"narrowed"|"moved","follow_notice_reason": "stop_removed"|"trip_removed"|"trip_skips_stop"|"routes_gone"|"route_removed"|"no_access","follow_schedule": "service_days"|"weekdays"|"once","follow_scope": "stop"|"routes"|"trip"|"live_trip"|"audience","gtfs_source_status": "new"|"ok"|"failed"|"held"|"gone"|"excluded","gtfs_version_status": "received"|"rejected"|"duplicate"|"staged"|"active"|"superseded"|"withdrawn","late_reason": "traffic"|"weather"|"road_closed"|"many_riders"|"other","post_category": "cancellation"|"delay"|"general"|"event","route_recording_status": "recording"|"review"|"converted"|"discarded","route_visibility": "public"|"invited_map"|"invited_eta","shape_source": "recording"|"drawn"|"import","shift_ended_how": "by_hand"|"automatic"|"takeover","staff_role_kind": "owner"|"editor"|"driver","stop_event_state": "upcoming"|"approaching"|"arrived"|"departed"|"passed","trip_end_reason": "breakdown"|"accident"|"road_closed"|"other","trip_instance_kind": "scheduled"|"live","trip_instance_status": "planned"|"active"|"completed"|"cancelled","trip_started_by": "schedule"|"driver","vehicle_booking_kind": "booking"|"block","vehicle_event_type": "tag_seen"|"tag_gone"|"tags_on_board"|"device_health"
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
            "alert_kind": ["approaching", "passed", "delayed", "cancelled"],"alert_trigger": ["minutes", "stops"],"boarding_event_kind": ["boarded", "alighted", "on_board_at_trip_end"],"calendar_exception_type": ["added", "removed"],"checklist_item_kind": ["yes_no", "number", "text", "choice", "photo"],"checklist_moment": ["shift_start", "shift_end", "before_trip"],"crew_role": ["driver", "assistant"],"device_platform": ["ios", "android", "web"],"follow_notice_kind": ["ended", "narrowed", "moved"],"follow_notice_reason": ["stop_removed", "trip_removed", "trip_skips_stop", "routes_gone", "route_removed", "no_access"],"follow_schedule": ["service_days", "weekdays", "once"],"follow_scope": ["stop", "routes", "trip", "live_trip", "audience"],"gtfs_source_status": ["new", "ok", "failed", "held", "gone", "excluded"],"gtfs_version_status": ["received", "rejected", "duplicate", "staged", "active", "superseded", "withdrawn"],"late_reason": ["traffic", "weather", "road_closed", "many_riders", "other"],"post_category": ["cancellation", "delay", "general", "event"],"route_recording_status": ["recording", "review", "converted", "discarded"],"route_visibility": ["public", "invited_map", "invited_eta"],"shape_source": ["recording", "drawn", "import"],"shift_ended_how": ["by_hand", "automatic", "takeover"],"staff_role_kind": ["owner", "editor", "driver"],"stop_event_state": ["upcoming", "approaching", "arrived", "departed", "passed"],"trip_end_reason": ["breakdown", "accident", "road_closed", "other"],"trip_instance_kind": ["scheduled", "live"],"trip_instance_status": ["planned", "active", "completed", "cancelled"],"trip_started_by": ["schedule", "driver"],"vehicle_booking_kind": ["booking", "block"],"vehicle_event_type": ["tag_seen", "tag_gone", "tags_on_board", "device_health"]
          }
        }
} as const
