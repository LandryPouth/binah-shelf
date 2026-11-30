import { Controller, Get, Module } from '@nestjs/common';

// Fixture of src/roles-coverage.spec.ts (review round 6): an unguarded controller that
// is not exported, served by an exported module that AdminModule does not import.
@Controller('desk')
class DeskController {
  @Get('users')
  list() {
    return [];
  }
}

@Module({ controllers: [DeskController] })
export class DeskModule {}
