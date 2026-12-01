import { Module } from '@nestjs/common';
import { RoleGrants } from './role-grants.js';

/**
 * The one instance of `RoleGrants`, owned by `identity`: a module that asks for a role change
 * imports this module, never provides the class itself (story 03-01, review round 1).
 */
@Module({
  providers: [RoleGrants],
  exports: [RoleGrants],
})
export class RoleGrantsModule {}
