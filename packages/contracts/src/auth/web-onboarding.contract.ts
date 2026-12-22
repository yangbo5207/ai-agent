import { z } from 'zod'
import { WebPasswordLoginResponseSchema } from './web-password-login.contract'
import { GrowthAttributionSchema } from '../growth/growth.contract'

const email=z.string().trim().email().max(254)
const password=z.string().min(10).max(72).refine(value=>new TextEncoder().encode(value).length<=72,'密码不能超过72字节')
export const WebRegisterRequestSchema=z.object({email,password,name:z.string().trim().min(1).max(120),attribution:GrowthAttributionSchema.optional()}).strict()
export const WebRegisterResponseSchema=WebPasswordLoginResponseSchema
export const WebRecoveryRequestSchema=z.object({email,contact:z.string().trim().min(3).max(300),details:z.string().trim().min(10).max(1500)}).strict()
export const WebRecoveryResponseSchema=z.object({requestId:z.string(),message:z.string()})
export const WebResetPasswordRequestSchema=z.object({token:z.string().regex(/^[a-f0-9]{64}$/),password}).strict()
export const WebResetPasswordResponseSchema=z.object({reset:z.literal(true)})
export const RecoveryRequestItemSchema=z.object({id:z.string(),email:z.string(),contact:z.string(),details:z.string(),userId:z.string().nullable(),status:z.enum(['pending','issued','completed','rejected']),createdAtMs:z.number(),reviewedAtMs:z.number().nullable(),expiresAtMs:z.number().nullable(),reviewReason:z.string().nullable()})
export const RecoveryRequestsResponseSchema=z.object({items:z.array(RecoveryRequestItemSchema),page:z.number(),pageSize:z.number(),total:z.number()})
export const IssueRecoveryTokenRequestSchema=z.object({identityVerified:z.literal(true),reason:z.string().trim().min(10).max(1000)}).strict()
export const IssueRecoveryTokenResponseSchema=z.object({requestId:z.string(),token:z.string(),expiresAtMs:z.number()})
export const RejectRecoveryRequestSchema=z.object({reason:z.string().trim().min(1).max(1000)}).strict()
export const RejectRecoveryResponseSchema=z.object({rejected:z.literal(true)})
export type WebRegisterRequest=z.infer<typeof WebRegisterRequestSchema>
export type WebRegisterResponse=z.infer<typeof WebRegisterResponseSchema>
export type WebRecoveryRequest=z.infer<typeof WebRecoveryRequestSchema>
export type WebRecoveryResponse=z.infer<typeof WebRecoveryResponseSchema>
export type WebResetPasswordRequest=z.infer<typeof WebResetPasswordRequestSchema>
export type WebResetPasswordResponse=z.infer<typeof WebResetPasswordResponseSchema>
export type RecoveryRequestItem=z.infer<typeof RecoveryRequestItemSchema>
export type RecoveryRequestsResponse=z.infer<typeof RecoveryRequestsResponseSchema>
export type IssueRecoveryTokenRequest=z.infer<typeof IssueRecoveryTokenRequestSchema>
export type IssueRecoveryTokenResponse=z.infer<typeof IssueRecoveryTokenResponseSchema>
export type RejectRecoveryRequest=z.infer<typeof RejectRecoveryRequestSchema>
export type RejectRecoveryResponse=z.infer<typeof RejectRecoveryResponseSchema>
