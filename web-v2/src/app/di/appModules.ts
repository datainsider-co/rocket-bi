import type { DiModule } from '@/core/di/Container';
import { AdminModule } from '@/core/admin/AdminModule';
import { AuthModule } from '@/core/auth/AuthModule';
import { ConnectionModule } from '@/core/connection/ConnectionModule';
import { DashboardModule } from '@/core/dashboard/DashboardModule';
import { DataCookModule } from '@/core/data-cook/DataCookModule';
import { DirectoryModule } from '@/core/directory/DirectoryModule';
import { IngestionModule } from '@/core/ingestion/IngestionModule';
import { OAuthModule } from '@/core/oauth/OAuthService';
import { PermissionModule } from '@/core/permission/PermissionModule';
import { QueryModule } from '@/core/query/QueryService';
import { RelationshipModule } from '@/core/relationship/RelationshipModule';
import { RlsModule } from '@/core/rls/RlsPolicyService';
import { SchemaEditModule } from '@/core/schema/SchemaEditService';
import { SchemaModule } from '@/core/schema/SchemaService';
import { WarehouseModule } from '@/core/schema/WarehouseModule';
import { SemanticModule } from '@/core/semantic/SemanticModule';
import { ShareModule } from '@/core/share/ShareModule';
import { UserModule } from '@/core/user/UserService';
import { HttpModule } from './HttpModule';

/** Bound in order when the app starts, like v1's `Di.init([...])`. Feature modules go after `HttpModule`. */
export const appModules: readonly DiModule[] = [
  HttpModule,
  AuthModule,
  PermissionModule,
  ConnectionModule,
  DirectoryModule,
  DashboardModule,
  QueryModule,
  SchemaModule,
  SchemaEditModule,
  WarehouseModule,
  RlsModule,
  RelationshipModule,
  SemanticModule,
  UserModule,
  ShareModule,
  IngestionModule,
  DataCookModule,
  AdminModule,
  OAuthModule
];
