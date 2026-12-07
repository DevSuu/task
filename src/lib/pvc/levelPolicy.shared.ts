type PvcPolicyInput = {
  isAppAdmin?: boolean;
  appRole?: string | null;
  pvcRole?: string | null;
  orgUnitLevel?: number | null;
  managesPvcApprovalUnit?: boolean;
  boardCatalogView?: boolean;
};

export function canActAsPvcApprover({
  isAppAdmin,
  appRole,
  pvcRole,
  managesPvcApprovalUnit,
}: PvcPolicyInput) {
  return Boolean(
    isAppAdmin ||
    pvcRole === "approver" ||
    pvcRole === "admin" ||
    (appRole === "Leader" && managesPvcApprovalUnit)
  );
}

export function canSubmitPvcByLevel({ isAppAdmin, appRole, boardCatalogView }: PvcPolicyInput) {
  if (boardCatalogView) return false;
  return Boolean(isAppAdmin || appRole === "Employee" || appRole === "Leader" || appRole === "Student");
}

export function isPvcBoardCatalogView({ isAppAdmin, pvcRole, orgUnitLevel }: PvcPolicyInput) {
  void orgUnitLevel;
  void isAppAdmin;
  return pvcRole === "board";
}
