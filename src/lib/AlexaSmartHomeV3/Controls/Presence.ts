import Motion from './Motion';

/**
 * A presence sensor (radar, mmWave) that also sees a person sitting still.
 *
 * Alexa has no presence sensor of its own, so it is offered as a motion sensor. The name of the class is the
 * device type of the type-detector, see `Control.type`.
 */
export default class Presence extends Motion {}
