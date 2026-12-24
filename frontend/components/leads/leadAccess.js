// One source for what the signed-in person may do with a lead, used by the lead page and the deal page.
export function leadStatusOf(lead) {
  const status = lead?.status;
  return typeof status === 'string' ? status : status?.value ?? String(status ?? '');
}

export function leadAccess(lead, pathname = '', user = null) {
  const status = leadStatusOf(lead);
  const isConverted = status === 'Converted';
  const leadsManager = pathname.startsWith('/manager') || pathname.startsWith('/md');
  const canReassign = !isConverted && leadsManager;
  return {
    canEdit: !['Converted', 'Lost', 'Lost Client'].includes(status),
    canAddTask: true,
    canAddNote: true,
    canReassign,
    canSendToPool: canReassign && !!lead?.assigned_to_id,
    // A rep works only on leads they own; the API refuses the rest, so don't offer those buttons.
    canWork: !pathname.startsWith('/sales') || Number(lead?.assigned_to_id) === Number(user?.id),
  };
}
