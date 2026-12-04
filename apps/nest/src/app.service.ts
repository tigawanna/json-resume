import { Injectable } from "@nestjs/common";
import { useLogger } from "evlog/nestjs";

@Injectable()
export class AppService {
  getHello(): string {
    const log = useLogger();
    log.set({ greeting: { kind: "hello" } });
    return "Hello World!";
  }
}
