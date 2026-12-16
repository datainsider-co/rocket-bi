import type { DiModule } from '@/core/di/Container';
import { ApiClient } from '@/core/http/tokens';
import { HttpSemanticService, SemanticService } from './SemanticService';

export const SemanticModule: DiModule = di => {
  di.bindSingleton(SemanticService, d => new HttpSemanticService(d.get(ApiClient)));
};
