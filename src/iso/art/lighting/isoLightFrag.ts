import { POINT_LIGHT_HEIGHT } from '../../../config/visual';
import { SEASON_APPLY, seasonGlsl } from './seasonShader';

/**
 * Phaser's Light2D shader with two changes for the isometric world:
 *  1. a directional sun (view-space direction + colour) on top of the
 *     ambient term, so flat ground is lit by sun height, not by the
 *     distance to some far point light;
 *  2. point lights reconstruct the world offset on the iso ground plane
 *     (screen dy ↔ depth × 2) and sit POINT_LIGHT_HEIGHT above their
 *     ground point, giving elliptical pools that light walls facing them.
 * Normals are in view space (x right, y up, z to viewer); see viewSpace.ts.
 */
export function buildIsoLightFrag(season: boolean, foliage = false): string {
  return `
#define SHADER_NAME ISO_LIGHT_FS
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif

struct Light { vec2 position; vec3 color; float intensity; float radius; };
const int kMaxLights = %LIGHT_COUNT%;
const float kHeight = ${POINT_LIGHT_HEIGHT.toFixed(1)};

uniform vec4 uCamera;
uniform sampler2D uMainSampler;
uniform sampler2D uNormSampler;
uniform vec3 uAmbientLightColor;
uniform Light uLights[kMaxLights];
uniform mat3 uInverseRotationMatrix;
uniform int uLightCount;
uniform vec3 uSunDir;
uniform vec3 uSunColor;

varying vec2 outTexCoord;
varying float outTexId;
varying float outTintEffect;
varying vec4 outTint;
${season ? seasonGlsl(foliage) : ''}
void main ()
{
    vec4 texel = vec4(outTint.bgr * outTint.a, outTint.a);
    vec4 texture = texture2D(uMainSampler, outTexCoord);
    vec4 color = texture * texel;
    if (outTintEffect == 1.0) {
        color.rgb = mix(texture.rgb, outTint.bgr * outTint.a, texture.a);
    } else if (outTintEffect == 2.0) {
        color = texel;
    }

    vec3 n = normalize(uInverseRotationMatrix * (texture2D(uNormSampler, outTexCoord).rgb * 2.0 - 1.0));
${season ? SEASON_APPLY : ''}    vec3 light = uAmbientLightColor + uSunColor * max(dot(n, uSunDir), 0.0);

    for (int i = 0; i < kMaxLights; ++i) {
        if (i < uLightCount) {
            Light l = uLights[i];
            vec2 d = (l.position - gl_FragCoord.xy) / uCamera.w;
            float depth = -2.0 * d.y;
            float dist = length(vec2(d.x, depth));
            float att = clamp(1.0 - dist / l.radius, 0.0, 1.0);
            att *= att;
            vec3 L = normalize(vec3(d.x, d.y + 0.866 * kHeight, 0.866 * depth + 0.5 * kHeight));
            float diff = max(dot(n, L), 0.0) * 0.75 + 0.25;
            light += l.color * (l.intensity * att * diff);
        }
    }
    gl_FragColor = vec4(color.rgb * light, color.a);
}
`;
}
