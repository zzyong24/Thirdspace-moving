//! 重试与退避（SERVICE_CONTRACT §4.2）：TRANSIENT/RATE 重试 ≤3 次，
//! 退避 `2s × 2^attempt` 上限 30s。sleep 可注入，测试不真睡。

use std::future::Future;
use std::pin::Pin;
use std::sync::Arc;
use std::time::Duration;

/// 可注入的异步 sleep（测试注入记录器，不真睡）。
pub type SleepFn = Arc<dyn Fn(Duration) -> Pin<Box<dyn Future<Output = ()> + Send>> + Send + Sync>;

/// 生产默认：tokio 定时器。
pub fn tokio_sleep() -> SleepFn {
    Arc::new(|d| Box::pin(tokio::time::sleep(d)))
}

/// 重试参数（契约 §4.2 统一默认，adapter 可声明覆盖）。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct RetryPolicy {
    /// 最大重试次数（不含首次请求）。
    pub max_retries: u32,
    /// 退避基数（契约：2s）。
    pub base: Duration,
    /// 退避上限（契约：30s）。
    pub cap: Duration,
}

impl Default for RetryPolicy {
    fn default() -> Self {
        Self {
            max_retries: 3,
            base: Duration::from_secs(2),
            cap: Duration::from_secs(30),
        }
    }
}

impl RetryPolicy {
    /// 第 `attempt` 次重试前的退避时长（attempt 从 0 计）：
    /// `base × 2^attempt`，上限 `cap`。溢出安全。
    pub fn delay(&self, attempt: u32) -> Duration {
        // 2^attempt，attempt ≥ 63 时必然超过 cap，直接封顶避免移位溢出
        let factor = if attempt >= 63 {
            u64::MAX
        } else {
            1u64 << attempt
        };
        self.base.saturating_mul(factor.min(u32::MAX as u64) as u32).min(self.cap)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn backoff_grows_exponentially_and_caps_at_30s() {
        let p = RetryPolicy::default();
        // 契约 §4.2：2s × 2^attempt
        assert_eq!(p.delay(0), Duration::from_secs(2));
        assert_eq!(p.delay(1), Duration::from_secs(4));
        assert_eq!(p.delay(2), Duration::from_secs(8));
        // 上限 30s
        assert_eq!(p.delay(4), Duration::from_secs(30));
        // 大 attempt 不得溢出
        assert_eq!(p.delay(63), Duration::from_secs(30));
        assert_eq!(p.delay(u32::MAX), Duration::from_secs(30));
    }
}
