/// <reference types="@rsbuild/core/types" />

interface ImportMetaEnv {
  /** True in the standalone app's build (rsbuild.config.ts), false in the remote web loads. */
  readonly OPERATION_STANDALONE: boolean;
}
