import { Injectable, Logger, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import { DeliveryService } from '../modules/delivery/delivery.service';
import { DispatchService } from '../modules/delivery/dispatch.service';
import { RidesService } from '../modules/rides/rides.service';

const ROUND_MS = 3_000;
const SWEEP_MS = 60_000;

/** The dispatchers' clock: asks the next courier or driver every few seconds, and clears unanswered orders every minute. */
@Injectable()
export class DispatchLoop implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(DispatchLoop.name);
  private running = false;
  private loop: Promise<void> | null = null;
  private stop: () => void = () => undefined;

  constructor(
    private readonly dispatch: DispatchService,
    private readonly delivery: DeliveryService,
    private readonly rides: RidesService,
  ) {}

  onApplicationBootstrap(): void {
    this.running = true;
    this.loop = this.run();
  }

  async onApplicationShutdown(): Promise<void> {
    this.running = false;
    this.stop();
    await this.loop;
  }

  private async run(): Promise<void> {
    let swept = 0;
    while (this.running) {
      await Promise.all([this.dispatch.wake(), this.rides.wake()]);
      if (Date.now() - swept >= SWEEP_MS) {
        swept = Date.now();
        await this.delivery.cancelUnanswered().catch((err: unknown) => this.logger.error({ err }, 'unanswered orders sweep failed'));
      }
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, ROUND_MS);
        this.stop = () => {
          clearTimeout(timer);
          resolve();
        };
      });
    }
  }
}
