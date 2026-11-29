const service = require("../services/adminService");
const ok = (res, message, data, status = 200) => res.status(status).json({ success: true, message, data });
module.exports = {
    summary: async (req, res) => ok(res, "Summary retrieved successfully", await service.summary()),
    listUsers: async (req, res) => ok(res, "Users retrieved successfully", await service.listUsers(req.query)),
    listAudit: async (req, res) => ok(res, "Audit log retrieved successfully", await service.listAudit(req.query)),
    auditFacets: async (req, res) => ok(res, "Audit filters retrieved successfully", await service.auditFacets()),
    createUser: async (req, res) => ok(res, "User created successfully", await service.createUser(req.user, req.body || {}, req.ip), 201),
    setActive: async (req, res) => ok(res, "User updated successfully", await service.setActive(req.user, req.params.userId, (req.body || {}).is_active, req.ip)),
    deleteUser: async (req, res) => ok(res, "User deleted permanently", await service.deleteUser(req.user, req.params.userId, (req.body || {}).confirm_email, req.ip)),
    resetPassword: async (req, res) => ok(res, "Password reset successfully", await service.resetPassword(req.user, req.params.userId, (req.body || {}).new_password, req.ip)),
    resetMfa: async (req, res) => ok(res, "Two-factor sign-in removed", await service.resetMfa(req.user, req.params.userId, req.ip)),
    createPharmacy: async (req, res) => ok(res, "Pharmacy created successfully", await service.createPharmacy(req.user, req.body || {}, req.ip), 201)
};
