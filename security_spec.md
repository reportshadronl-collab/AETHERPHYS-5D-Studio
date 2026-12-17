# Security Specification — AetherPhys 5D Studio Firestore Rules

## 1. Data Invariants
1. **Strict Ownership**: Every document in `/worlds/{worldId}`, `/prefabs/{prefabId}`, and `/blueprints/{ruleId}` MUST carry `ownerId == request.auth.uid` on creation, and `ownerId` is immutable on update.
2. **Verified Users Only**: All writes require `request.auth != null && request.auth.token.email_verified == true`.
3. **No Blanket Reads or Queries**: `get` and `list` are strictly scoped to `resource.data.ownerId == request.auth.uid`.
4. **Strict Keys & No Shadow Fields**: Creation requires exact `hasAll` + `hasOnly` matching the blueprint schema; updates use `affectedKeys().hasOnly(...)` action allowlists.
5. **Bounded Arrays & Strings**: `actors` array is bounded to `size() <= 120`, `components` array is bounded to `size() <= 10`, every string has explicit `.size()` bounds, and all IDs satisfy `isValidId(id)`.
6. **Server Temporal Integrity**: `createdAt == request.time` on create (immutable thereafter), `updatedAt == request.time` on create and update.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated Create**: Creating `/worlds/w1` with `request.auth == null`.
2. **Unverified Email Write**: Creating `/worlds/w1` with `email_verified: false`.
3. **Identity Spoofing**: Creating `/worlds/w1` with `ownerId: "victim_uid"` while authenticated as `"attacker_uid"`.
4. **Shadow Field Injection**: Creating `/worlds/w1` with extra ghost field `isAdmin: true`.
5. **ID Poisoning**: Creating `/worlds/../../evil!payload_of_1500_chars`.
6. **Array Overflow DoS**: Creating `/worlds/w1` with `actors.size() == 500`.
7. **Value Poisoning on Update**: Updating `name` on `/worlds/w1` to a boolean `true` or 500-char string.
8. **Immutable Field Tampering**: Updating `ownerId` or `createdAt` on `/worlds/w1`.
9. **Client Timestamp Forgery**: Creating `/prefabs/p1` with a past client timestamp instead of `request.time`.
10. **Cross-Tenant Read**: Reading `/worlds/victim_world` as `"attacker_uid"`.
11. **Unscoped List Scraping**: Listing `/worlds` without `where('ownerId', '==', uid)`.
12. **Invalid Enum Injection**: Creating `/blueprints/r1` with `triggerType: "EXEC_SHELL"`.
