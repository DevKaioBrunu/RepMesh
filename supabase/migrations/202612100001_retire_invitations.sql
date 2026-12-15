-- O histórico de convites permanece para auditoria e para o ensaio de reversão;
-- as operações legadas não estão disponíveis aos clientes nem ao servidor.
revoke all on function public.register_student(text,text,text,text,text),
 public.invitation_action(uuid,text),public.accept_invitation(text),
 public.invitation_delivery(uuid,uuid) from public,anon,authenticated,service_role;
revoke select on public.invitations from anon,authenticated;
