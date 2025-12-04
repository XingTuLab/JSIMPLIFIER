declare module "acorn-logical-assignment" {
    import { Plugin } from 'acorn';

    const logicalAssignment: Plugin<void, any>;
    export default logicalAssignment;

  }