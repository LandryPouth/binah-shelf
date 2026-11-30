import { Controller, Get, Module, type DynamicModule } from '@nestjs/common';

// Fixture of src/roles-coverage.spec.ts (review round 6): a controller reachable only
// through a function, so neither it nor its module is exported. The scan must say so.
@Controller('vault')
class VaultController {
  @Get()
  list() {
    return [];
  }
}

@Module({ controllers: [VaultController] })
class VaultModule {}

export function vaultModule(): DynamicModule {
  return { module: VaultModule };
}
