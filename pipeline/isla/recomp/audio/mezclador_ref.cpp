// GPL-3.0. Referencia nativa del Mixer del engine (wiiparty-recomp, engine/src/audio/audio.cpp, función Mixer::fill y Kernel) sin hilos ni
// reloj, para comparar muestra a muestra con web/app/isla/audio/mezclador.js (comparar.sh). Entrada: S16 estéreo entrelazado por stdin a
// `fuente` Hz; alterna «empujar P cuadros» y «pedir F muestras» como lo haría el dispositivo; salida: float32 L,R entrelazado por stdout.
//   mezclador_ref <fuente> <dispositivo> <P> <F> < pcm.s16 > salida.f32
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <deque>
#include <vector>

constexpr double kTargetLatency = 0.06, kMaxLatency = 0.2, kMaxRateCorrection = 0.005, kFadeSeconds = 0.004, kCutoff = 0.95;
constexpr int kTaps = 16, kPhases = 512;
constexpr double kPi = 3.14159265358979323846;
struct Frame { float left, right; };
struct Kernel {
    float weights[kPhases + 1][kTaps];
    Kernel() {
        for (int phase = 0; phase <= kPhases; phase++) {
            double fraction = static_cast<double>(phase) / kPhases, sum = 0.0;
            for (int tap = 0; tap < kTaps; tap++) {
                double x = tap - (kTaps / 2 - 1) - fraction;
                double sinc = x == 0.0 ? kCutoff : std::sin(kPi * kCutoff * x) / (kPi * x);
                double w = (x + kTaps / 2.0) / kTaps;
                double window = 0.42 - 0.5 * std::cos(2.0 * kPi * w) + 0.08 * std::cos(4.0 * kPi * w);
                weights[phase][tap] = static_cast<float>(sinc * window);
                sum += sinc * window;
            }
            for (int tap = 0; tap < kTaps; tap++) weights[phase][tap] = static_cast<float>(weights[phase][tap] / sum);
        }
    }
};
static const Kernel filter_;
std::deque<Frame> g_queue;
uint32_t g_source_rate = 32000;
double device_rate_ = 48000, position_ = 0.0;
bool primed_ = false;
float gain_ = 0.0f;
Frame history_[kTaps] = {};
void fill(Frame* mixed, uint32_t available) {
    size_t limit = static_cast<size_t>(kMaxLatency * g_source_rate);
    size_t target = static_cast<size_t>(kTargetLatency * g_source_rate);
    if (g_queue.size() > limit) {
        g_queue.erase(g_queue.begin(), g_queue.begin() + static_cast<std::ptrdiff_t>(g_queue.size() - target));
        gain_ = 0.0f;
    }
    if (!primed_ && g_queue.size() >= target) primed_ = true;
    double error = (static_cast<double>(g_queue.size()) - static_cast<double>(target)) / static_cast<double>(target);
    double correction = std::clamp(error * kMaxRateCorrection, -kMaxRateCorrection, kMaxRateCorrection);
    double step = g_source_rate / device_rate_ * (1.0 + correction);
    float fade = static_cast<float>(1.0 / (kFadeSeconds * device_rate_));
    for (uint32_t i = 0; i < available; i++) {
        if (primed_) {
            position_ += step;
            while (position_ >= 1.0) {
                position_ -= 1.0;
                std::copy(history_ + 1, history_ + kTaps, history_);
                if (!g_queue.empty()) { history_[kTaps - 1] = g_queue.front(); g_queue.pop_front(); }
                else primed_ = false;
            }
        }
        gain_ = primed_ ? std::min(1.0f, gain_ + fade) : std::max(0.0f, gain_ - fade);
        const float* weights = filter_.weights[static_cast<int>(position_ * kPhases)];
        Frame sample{0.0f, 0.0f};
        for (int tap = 0; tap < kTaps; tap++) { sample.left += history_[tap].left * weights[tap]; sample.right += history_[tap].right * weights[tap]; }
        mixed[i] = {sample.left * gain_, sample.right * gain_};
    }
}
int main(int argc, char** argv) {
    if (argc < 5) return 2;
    g_source_rate = std::atoi(argv[1]); device_rate_ = std::atof(argv[2]);
    uint32_t P = std::atoi(argv[3]), F = std::atoi(argv[4]);
    std::vector<int16_t> in(P * 2);
    std::vector<Frame> out(F);
    while (std::fread(in.data(), 4, P, stdin) == P) {
        for (uint32_t i = 0; i < P; i++) g_queue.push_back({in[2 * i] / 32768.0f, in[2 * i + 1] / 32768.0f});
        fill(out.data(), F);
        std::fwrite(out.data(), sizeof(Frame), F, stdout);
    }
}
